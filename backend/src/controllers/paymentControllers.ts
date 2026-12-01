
import type { Request, Response } from "express";

import * as paymentService from "../services/paymentServices";
import * as bookingServices from "../services/bookingServices";

import { createNotification } from "../services/notificationServices";
import { query } from "../config/database";

function isValidDate(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function calculateNights(checkIn: string, checkOut: string): number {
  const start = new Date(`${checkIn}T00:00:00.000Z`);
  const end = new Date(`${checkOut}T00:00:00.000Z`);

  return Math.round(
    (end.getTime() - start.getTime()) / 86400000
  );
}

export const initializePaymentController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const userId = Number(req.tokenData?.userId);

    if (!Number.isInteger(userId) || userId <= 0) {
      res.status(401).json({
        success: false,
        message: "Please log in before making a payment."
      });
      return;
    }

    const {
      accommodation_id,
      room_id,
      guests,
      check_in,
      check_out
    } = req.body?.bookingDetails || {};

    const accommodationId = Number(accommodation_id);
    const roomId = Number(room_id);
    const guestCount = Number(guests);

    if (
      !Number.isInteger(accommodationId) ||
      accommodationId <= 0 ||
      !Number.isInteger(roomId) ||
      roomId <= 0 ||
      !Number.isInteger(guestCount) ||
      guestCount < 1 ||
      guestCount > 2
    ) {
      res.status(400).json({
        success: false,
        message: "Please select a valid room and guest count."
      });
      return;
    }

    if (!isValidDate(check_in) || !isValidDate(check_out)) {
      res.status(400).json({
        success: false,
        message: "Please provide valid check-in and check-out dates."
      });
      return;
    }

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const checkInDate = new Date(`${check_in}T00:00:00.000Z`);
    const checkOutDate = new Date(`${check_out}T00:00:00.000Z`);

    if (checkInDate < today || checkOutDate <= checkInDate) {
      res.status(400).json({
        success: false,
        message: "Check-in cannot be in the past and check-out must follow check-in."
      });
      return;
    }

    const nights = calculateNights(check_in, check_out);

    const detailsResult = await query(
      `
        SELECT
          u.email,
          r.id AS room_id,
          r.accommodation_id,
          r.room_type,
          r.price_per_night,
          r.is_available
        FROM users u
        JOIN rooms r
          ON r.id = $2
         AND r.accommodation_id = $3
        WHERE u.id = $1
        LIMIT 1
      `,
      [userId, roomId, accommodationId]
    );

    if (!detailsResult.rows.length) {
      res.status(404).json({
        success: false,
        message: "Your account or selected room could not be found."
      });
      return;
    }

    const bookingInfo = detailsResult.rows[0];

    if (!bookingInfo.email) {
      res.status(400).json({
        success: false,
        message: "Your account needs a valid email address."
      });
      return;
    }

    if (!bookingInfo.is_available) {
      res.status(409).json({
        success: false,
        message: "This room is currently unavailable."
      });
      return;
    }

    const pricePerNight = Number(bookingInfo.price_per_night);

    if (!Number.isFinite(pricePerNight) || pricePerNight <= 0) {
      res.status(400).json({
        success: false,
        message: "The selected room has an invalid price."
      });
      return;
    }

    const totalAmount = Number(
      (pricePerNight * nights).toFixed(2)
    );

    const conflictResult = await query(
      `
        SELECT id
        FROM bookings
        WHERE room_id = $1
          AND status IN ('pending', 'confirmed')
          AND check_in < $3::date
          AND check_out > $2::date
        LIMIT 1
      `,
      [roomId, check_in, check_out]
    );

    if (conflictResult.rows.length) {
      res.status(409).json({
        success: false,
        message: "This room is already booked for your selected dates."
      });
      return;
    }

    const reference = `WH-${Date.now()}-${crypto.randomUUID()}`;

    const paystackData =
      await paymentService.initializePaystackTransaction({
        email: String(bookingInfo.email).trim(),
        amount: totalAmount,
        currency: "ZAR",
        reference,
        metadata: {
          user_id: userId,
          accommodation_id: accommodationId,
          room_id: roomId,
          check_in,
          check_out,
          guests: guestCount,
          nights,
          price_per_night: pricePerNight,
          total_amount: totalAmount
        }
      });

    res.status(200).json({
      success: true,
      message: "Payment initialized successfully.",
      data: {
        authorization_url: paystackData.authorization_url,
        access_code: paystackData.access_code,
        reference: paystackData.reference,
        amount: totalAmount
      }
    });
  } catch (error: unknown) {
    console.error("Payment initialization error:", error);

    res.status(500).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not initialize payment."
    });
  }
};

export const verifyPaymentController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const reference = String(req.params.reference || "").trim();
    const userId = Number(req.tokenData?.userId);

    if (!reference) {
      res.status(400).json({
        success: false,
        message: "Missing Paystack transaction reference."
      });
      return;
    }

    if (!Number.isInteger(userId) || userId <= 0) {
      res.status(401).json({
        success: false,
        message: "Please log in to verify your payment."
      });
      return;
    }

    const transaction =
      await paymentService.verifyPaystackTransaction(reference);

    if (
      transaction.reference !== reference ||
      transaction.status !== "success" ||
      transaction.currency !== "ZAR"
    ) {
      res.status(400).json({
        success: false,
        message: "Paystack has not confirmed a successful ZAR payment."
      });
      return;
    }

    const metadata = transaction.metadata;

    if (!metadata || Number(metadata.user_id) !== userId) {
      res.status(403).json({
        success: false,
        message: "This payment does not belong to your account."
      });
      return;
    }

    const expectedAmount = Number(metadata.total_amount);
    const actualAmount = Number(transaction.amount);

    if (
      !Number.isFinite(expectedAmount) ||
      expectedAmount <= 0 ||
      actualAmount !== Math.round(expectedAmount * 100)
    ) {
      res.status(400).json({
        success: false,
        message: "The payment amount does not match the booking total."
      });
      return;
    }

    // Idempotency: repeated verification must not create another booking.
    const existing = await query(
      `
        SELECT b.id
        FROM bookings b
        WHERE b.payment_reference = $1
          AND b.user_id = $2
        LIMIT 1
      `,
      [reference, userId]
    );

    if (existing.rows.length) {
      const existingBooking = await bookingServices.getBookingDetailsById(
        Number(existing.rows[0].id),
        userId,
        false
      );

      res.status(200).json({
        success: true,
        message: "Payment has already been verified.",
        booking: existingBooking
      });
      return;
    }

    const accommodationId = Number(metadata.accommodation_id);
    const roomId = Number(metadata.room_id);
    const guests = Number(metadata.guests);

    if (
      !Number.isInteger(accommodationId) ||
      accommodationId <= 0 ||
      !Number.isInteger(roomId) ||
      roomId <= 0 ||
      !Number.isInteger(guests) ||
      guests < 1 ||
      guests > 2 ||
      !isValidDate(metadata.check_in) ||
      !isValidDate(metadata.check_out)
    ) {
      res.status(400).json({
        success: false,
        message: "The booking information attached to this payment is invalid."
      });
      return;
    }

    const nights = calculateNights(metadata.check_in, metadata.check_out);

    if (nights <= 0) {
      res.status(400).json({
        success: false,
        message: "The booking dates attached to this payment are invalid."
      });
      return;
    }

    // Recheck the actual database room price.
    const roomResult = await query(
      `
        SELECT price_per_night
        FROM rooms
        WHERE id = $1
          AND accommodation_id = $2
          AND is_available = TRUE
      `,
      [roomId, accommodationId]
    );

    if (!roomResult.rows.length) {
      res.status(409).json({
        success: false,
        message: "The selected room is no longer available. Please contact support."
      });
      return;
    }

    const actualPrice = Number(roomResult.rows[0].price_per_night);
    const databaseTotal = Number((actualPrice * nights).toFixed(2));

    if (
      Math.round(databaseTotal * 100) !== actualAmount ||
      Math.round(databaseTotal * 100) !== Math.round(expectedAmount * 100)
    ) {
      res.status(400).json({
        success: false,
        message: "The room price has changed. Please contact support before retrying."
      });
      return;
    }

    const createdBooking = await bookingServices.createBooking({
      user_id: userId,
      accommodation_id: accommodationId,
      room_id: roomId,
      check_in: metadata.check_in,
      check_out: metadata.check_out,
      guests
    });

    if (!createdBooking) {
      res.status(409).json({
        success: false,
        message: "Payment succeeded, but the room is no longer available. Please contact WildHeaven support with your payment reference."
      });
      return;
    }

    const updateResult = await query(
      `
        UPDATE bookings
        SET
          status = 'confirmed',
          payment_reference = $1,
          payment_method = 'paystack',
          payment_status = 'paid',
          paid_at = CURRENT_TIMESTAMP
        WHERE id = $2
          AND user_id = $3
        RETURNING id
      `,
      [reference, createdBooking.id, userId]
    );

    if (!updateResult.rows.length) {
      throw new Error("Unable to finalize the paid booking.");
    }

    const confirmedBooking = await bookingServices.getBookingDetailsById(
      Number(updateResult.rows[0].id),
      userId,
      false
    );

    if (!confirmedBooking) {
      throw new Error("The confirmed booking could not be retrieved.");
    }

    try {
      await createNotification({
        user_id: userId,
        title: "Your booking is confirmed!",
        message: `Payment received. Your stay at ${confirmedBooking.accommodation_name} is confirmed. Booking #${confirmedBooking.id}.`,
        type: "booking",
        link: "/my-bookings"
      });
    } catch (notificationError) {
      console.error("Payment notification error:", notificationError);
    }

    res.status(200).json({
      success: true,
      message: "Payment verified and booking confirmed successfully.",
      booking: confirmedBooking
    });
  } catch (error: unknown) {
    console.error("Payment verification error:", error);

    res.status(500).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not verify payment."
    });
  }
};
