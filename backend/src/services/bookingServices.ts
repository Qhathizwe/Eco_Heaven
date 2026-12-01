
import { pool, query } from "../config/database";
import type { CreateBookingInput } from "../types/app.types";

export async function createBookingTable(): Promise<void> {
  await query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_type WHERE typname = 'booking_status'
      ) THEN
        CREATE TYPE booking_status AS ENUM (
          'pending', 'confirmed', 'cancelled', 'completed'
        );
      END IF;
    END
    $$;
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS bookings (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      accommodation_id INTEGER NOT NULL
        REFERENCES accomodations(id) ON DELETE CASCADE,
      room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      check_in DATE NOT NULL,
      check_out DATE NOT NULL,
      guests INTEGER NOT NULL DEFAULT 1 CHECK (guests > 0),
      payment_reference VARCHAR(255) UNIQUE,
      payment_method VARCHAR(30) NOT NULL DEFAULT 'pay_on_site',
      payment_status VARCHAR(30) NOT NULL DEFAULT 'unpaid',
      price_per_night NUMERIC(10, 2),
      total_price NUMERIC(12, 2),
      paid_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      status booking_status NOT NULL DEFAULT 'pending',
      CHECK (check_out > check_in)
    );
  `);

  // Safe migrations for existing installations.
  await query(`
    ALTER TABLE bookings
      ADD COLUMN IF NOT EXISTS guests INTEGER NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS payment_method VARCHAR(30) NOT NULL DEFAULT 'pay_on_site',
      ADD COLUMN IF NOT EXISTS payment_status VARCHAR(30) NOT NULL DEFAULT 'unpaid',
      ADD COLUMN IF NOT EXISTS price_per_night NUMERIC(10, 2),
      ADD COLUMN IF NOT EXISTS total_price NUMERIC(12, 2),
      ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
  `);

  // Preserve historical prices where possible.
  await query(`
    UPDATE bookings b
    SET
      price_per_night = COALESCE(b.price_per_night, r.price_per_night),
      total_price = COALESCE(
        b.total_price,
        (b.check_out - b.check_in) * r.price_per_night
      ),
      payment_method = CASE
        WHEN b.payment_reference IS NOT NULL THEN 'paystack'
        ELSE COALESCE(b.payment_method, 'pay_on_site')
      END,
      payment_status = CASE
        WHEN b.payment_reference IS NOT NULL THEN 'paid'
        ELSE COALESCE(b.payment_status, 'unpaid')
      END,
      paid_at = CASE
        WHEN b.payment_reference IS NOT NULL THEN COALESCE(b.paid_at, b.created_at)
        ELSE b.paid_at
      END
    FROM rooms r
    WHERE r.id = b.room_id
      AND (
        b.price_per_night IS NULL
        OR b.total_price IS NULL
        OR b.payment_reference IS NOT NULL
      );
  `);

  await query(`
    CREATE INDEX IF NOT EXISTS bookings_room_dates_idx
    ON bookings (room_id, check_in, check_out);
  `);

  await query(`
    CREATE INDEX IF NOT EXISTS bookings_user_created_idx
    ON bookings (user_id, created_at DESC);
  `);

  console.log("Bookings table and payment columns initialized.");
}

function calculateNights(checkIn: string, checkOut: string): number {
  const start = new Date(`${checkIn}T00:00:00.000Z`);
  const end = new Date(`${checkOut}T00:00:00.000Z`);

  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    end <= start
  ) {
    throw new Error("Invalid booking dates.");
  }

  return Math.round(
    (end.getTime() - start.getTime()) / 86400000
  );
}

export async function createBooking(data: CreateBookingInput) {
  const nights = calculateNights(data.check_in, data.check_out);

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Lock the selected room while checking availability.
    const roomResult = await client.query(
      `
        SELECT id, accommodation_id, is_available, price_per_night
        FROM rooms
        WHERE id = $1
          AND accommodation_id = $2
        FOR UPDATE
      `,
      [data.room_id, data.accommodation_id]
    );

    const room = roomResult.rows[0];

    if (!room || !room.is_available) {
      await client.query("ROLLBACK");
      return null;
    }

    // Do not allow overlapping active reservations.
    const conflictResult = await client.query(
      `
        SELECT id
        FROM bookings
        WHERE room_id = $1
          AND status IN ('pending', 'confirmed')
          AND check_in < $3::date
          AND check_out > $2::date
        LIMIT 1
      `,
      [data.room_id, data.check_in, data.check_out]
    );

    if (conflictResult.rows.length > 0) {
      await client.query("ROLLBACK");
      return null;
    }

    const pricePerNight = Number(room.price_per_night);

    if (!Number.isFinite(pricePerNight) || pricePerNight <= 0) {
      throw new Error("The selected room has an invalid price.");
    }

    const totalPrice = Number(
      (pricePerNight * nights).toFixed(2)
    );

    const result = await client.query(
      `
        INSERT INTO bookings (
          user_id,
          accommodation_id,
          room_id,
          check_in,
          check_out,
          guests,
          status,
          payment_method,
          payment_status,
          price_per_night,
          total_price
        )
        VALUES ($1, $2, $3, $4, $5, $6, 'pending',
                'pay_on_site', 'unpaid', $7, $8)
        RETURNING *
      `,
      [
        data.user_id,
        data.accommodation_id,
        data.room_id,
        data.check_in,
        data.check_out,
        data.guests,
        pricePerNight,
        totalPrice,
      ]
    );

    await client.query("COMMIT");

    return result.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Create booking service error:", error);
    throw error;
  } finally {
    client.release();
  }
}

const bookingSelect = `
  SELECT
    b.id,
    b.user_id,
    b.accommodation_id,
    b.room_id,
    b.check_in,
    b.check_out,
    b.guests,
    b.status,
    b.created_at,
    b.payment_reference,
    b.payment_method,
    b.payment_status,
    b.paid_at,
    COALESCE(b.price_per_night, r.price_per_night) AS price_per_night,
    COALESCE(
      b.total_price,
      (b.check_out - b.check_in) * r.price_per_night
    ) AS total_price,
    a.name AS accommodation_name,
    a.address AS accommodation_address,
    a.pictures AS accommodation_pictures,
    a.province AS accommodation_province,
    a.star_rating AS accommodation_star_rating,
    r.room_type,
    r.description AS room_description,
    r.pictures AS room_pictures
`;

export async function getBookingsByUser(userId: number) {
  const result = await query(
    `
      ${bookingSelect}
      FROM bookings b
      JOIN accomodations a ON a.id = b.accommodation_id
      JOIN rooms r ON r.id = b.room_id
      WHERE b.user_id = $1
      ORDER BY b.created_at DESC, b.id DESC
    `,
    [userId]
  );

  return result.rows;
}

export const getAllBookings = async () => {
  const result = await query(
    `
      ${bookingSelect},
      u.name AS customer_name,
      u.surname AS customer_surname,
      u.email AS customer_email
      FROM bookings b
      JOIN accomodations a ON a.id = b.accommodation_id
      JOIN rooms r ON r.id = b.room_id
      JOIN users u ON u.id = b.user_id
      ORDER BY b.created_at DESC, b.id DESC
    `
  );

  return result.rows;
};

export const updateBookingStatus = async (
  bookingId: number,
  status: "pending" | "confirmed" | "cancelled" | "completed"
) => {
  const result = await query(
    `
      UPDATE bookings
      SET status = $1
      WHERE id = $2
      RETURNING *
    `,
    [status, bookingId]
  );

  return result.rows[0] ?? null;
};

export async function getBookingDetailsById(
  bookingId: number,
  userId: number,
  isAdmin: boolean
) {
  const result = await query(
    `
      ${bookingSelect},
      u.name AS customer_name,
      u.surname AS customer_surname,
      u.email AS customer_email
      FROM bookings b
      JOIN accomodations a ON a.id = b.accommodation_id
      JOIN rooms r ON r.id = b.room_id
      JOIN users u ON u.id = b.user_id
      WHERE b.id = $1
        AND ($2::boolean = TRUE OR b.user_id = $3)
      LIMIT 1
    `,
    [bookingId, isAdmin, userId]
  );

  return result.rows[0] ?? null;
}
