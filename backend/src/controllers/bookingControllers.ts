
import type { Request, Response } from "express";

import * as bookingServices from "../services/bookingServices";
import { createNotification } from "../services/notificationServices";

function isValidDateString(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

export async function createBookingController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const userId = Number(req.tokenData?.userId);

    if (!Number.isInteger(userId) || userId <= 0) {
      res.status(401).json({
        success: false,
        message: "Log in before booking a stay."
      });
      return;
    }

    const accommodationId = Number(req.body.accommodation_id);
    const roomId = Number(req.body.room_id);
    const guests = Number(req.body.guests ?? 1);

    const checkIn = req.body.check_in;
    const checkOut = req.body.check_out;

    if (
      !Number.isInteger(accommodationId) ||
      accommodationId < 1 ||
      !Number.isInteger(roomId) ||
      roomId < 1 ||
      !Number.isInteger(guests) ||
      guests < 1 ||
      guests > 2 ||
      !isValidDateString(checkIn) ||
      !isValidDateString(checkOut)
    ) {
      res.status(400).json({
        success: false,
        message: "Provide a valid accommodation, room, dates and guest count."
      });
      return;
    }

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const start = new Date(`${checkIn}T00:00:00.000Z`);
    const end = new Date(`${checkOut}T00:00:00.000Z`);

    if (start < today || end <= start) {
      res.status(400).json({
        success: false,
        message: "Check-in cannot be in the past and check-out must follow check-in."
      });
      return;
    }

    const booking = await bookingServices.createBooking({
      user_id: userId,
      accommodation_id: accommodationId,
      room_id: roomId,
      check_in: checkIn,
      check_out: checkOut,
      guests
    });

    if (!booking) {
      res.status(409).json({
        success: false,
        message: "This room is unavailable for the selected dates."
      });
      return;
    }

    try {
      await createNotification({
        user_id: userId,
        title: "Reservation received",
        message: `Your reservation #${booking.id} has been recorded. Payment is outstanding and will be settled at the property.`,
        type: "booking",
        link: `/payment-success?booking=${booking.id}`
      });
    } catch (notificationError) {
      console.error(
        "Booking notification error:",
        notificationError
      );
    }

    res.status(201).json({
      success: true,
      message: "Your reservation has been recorded. Payment is due at the property.",
      booking
    });
  } catch (error) {
    console.error("Create booking error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to create your booking."
    });
  }
}

export async function getMyBookingsController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const userId = Number(req.tokenData?.userId);

    if (!Number.isInteger(userId) || userId <= 0) {
      res.status(401).json({
        success: false,
        message: "Log in to view your bookings."
      });
      return;
    }

    const bookings = await bookingServices.getBookingsByUser(userId);

    res.status(200).json({
      success: true,
      bookings
    });
  } catch (error) {
    console.error("Get my bookings error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to retrieve your bookings."
    });
  }
}

export const getAllBookingsController = async (
  _req: Request,
  res: Response
) => {
  try {
    const bookings = await bookingServices.getAllBookings();

    return res.status(200).json({
      success: true,
      bookings
    });
  } catch (error) {
    console.error("Admin bookings error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve all bookings."
    });
  }
};

export const updateBookingStatusController = async (
  req: Request,
  res: Response
) => {
  try {
    const bookingId = Number(req.params.id);
    const { status } = req.body;

    const allowedStatuses = [
      "pending",
      "confirmed",
      "cancelled",
      "completed"
    ];

    if (!Number.isInteger(bookingId) || bookingId < 1) {
      return res.status(400).json({
        success: false,
        message: "Invalid booking ID."
      });
    }

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid booking status."
      });
    }

    const booking = await bookingServices.updateBookingStatus(
      bookingId,
      status
    );

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: "Booking not found."
      });
    }

    try {
      await createNotification({
        user_id: Number(booking.user_id),
        title: "Booking status updated",
        message: `Your booking #${booking.id} is now ${status}.`,
        type: "booking",
        link: "/my-bookings"
      });
    } catch (notificationError) {
      console.error("Status notification error:", notificationError);
    }

    return res.status(200).json({
      success: true,
      message: "Booking status updated successfully.",
      booking
    });
  } catch (error) {
    console.error("Update booking status error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to update booking status."
    });
  }
};

export async function getBookingByIdController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const bookingId = Number(req.params.id);
    const userId = Number(req.tokenData?.userId);
    const isAdmin = req.tokenData?.role === "admin";

    if (
      !Number.isInteger(bookingId) ||
      bookingId < 1 ||
      !Number.isInteger(userId) ||
      userId < 1
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid booking request."
      });
      return;
    }

    const booking = await bookingServices.getBookingDetailsById(
      bookingId,
      userId,
      isAdmin
    );

    if (!booking) {
      res.status(404).json({
        success: false,
        message: "Booking not found."
      });
      return;
    }

    res.status(200).json({
      success: true,
      booking
    });
  } catch (error) {
    console.error("Get booking details error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to retrieve booking details."
    });
  }
}
