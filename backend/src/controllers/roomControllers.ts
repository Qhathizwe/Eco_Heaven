
import type { Request, Response } from "express";

import * as roomService from "../services/roomServices";
import { query } from "../config/database";

function getUploadedImageUrls(req: Request): string[] {
  if (!req.files || !Array.isArray(req.files)) {
    return [];
  }

  return req.files
    .map((file) => file.path)
    .filter(
      (path): path is string =>
        typeof path === "string" && path.length > 0
    );
}

function parsePictures(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === "string")
      .filter(Boolean);
  }

  if (typeof value === "string" && value.trim()) {
    try {
      const parsed: unknown = JSON.parse(value);

      if (Array.isArray(parsed)) {
        return parsed.filter(
          (item): item is string => typeof item === "string"
        );
      }
    } catch {
      return [value.trim()];
    }
  }

  return [];
}

// --------------------------------------------------
// CREATE ROOM
// --------------------------------------------------

export const addRoomController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const accommodationId = Number(
      req.body.accommodation_id ??
      req.body.accomodation_id
    );

    const roomType = String(
      req.body.room_type ?? ""
    ).trim();

    const pricePerNight = Number(
      req.body.price_per_night
    );

    const description = String(
      req.body.description ?? ""
    ).trim();

    const isAvailable =
      req.body.is_available === undefined
        ? true
        : req.body.is_available === true ||
          req.body.is_available === "true";

    const pictures = [
      ...parsePictures(req.body.pictures),
      ...getUploadedImageUrls(req),
    ];

    if (
      !Number.isInteger(accommodationId) ||
      accommodationId <= 0 ||
      !roomType ||
      !description ||
      !Number.isFinite(pricePerNight) ||
      pricePerNight <= 0
    ) {
      res.status(400).json({
        success: false,
        message: "Provide a valid accommodation, room type, description and price greater than zero.",
      });
      return;
    }

    const room = await roomService.addRoomService({
      accommodation_id: accommodationId,
      room_type: roomType,
      price_per_night: pricePerNight,
      description,
      is_available: isAvailable,
      pictures,
    });

    res.status(201).json({
      success: true,
      data: room,
      message: "Room created successfully.",
    });
  } catch (error) {
    console.error("Add room error:", error);

    res.status(500).json({
      success: false,
      message: "Could not create room. Check the backend logs.",
    });
  }
};

// --------------------------------------------------
// GET ALL ROOMS
// --------------------------------------------------

export const getAllRoomsController = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const rooms = await roomService.getAllRooms();

    res.status(200).json({
      success: true,
      data: rooms,
    });
  } catch (error) {
    console.error("Fetch all rooms error:", error);

    res.status(500).json({
      success: false,
      message: "Could not fetch rooms.",
    });
  }
};

// --------------------------------------------------
// GET ROOMS BY ACCOMMODATION
// --------------------------------------------------

export const getRoomsByAccommodationController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const accommodationId = Number(
      req.params.accommodationId
    );

    if (
      !Number.isInteger(accommodationId) ||
      accommodationId <= 0
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid accommodation ID.",
      });
      return;
    }

    const rooms =
      await roomService.getRoomsByAccommodationService(
        accommodationId
      );

    res.status(200).json({
      success: true,
      data: rooms,
    });
  } catch (error) {
    console.error("Fetch accommodation rooms error:", error);

    res.status(500).json({
      success: false,
      message: "Could not fetch rooms for this accommodation.",
    });
  }
};

// --------------------------------------------------
// UPDATE ROOM
// --------------------------------------------------

export const updateRoomController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({
        success: false,
        message: "Invalid room ID.",
      });
      return;
    }

    const existingResult = await query(
      "SELECT * FROM rooms WHERE id = $1",
      [id]
    );

    if (!existingResult.rows.length) {
      res.status(404).json({
        success: false,
        message: "Room not found.",
      });
      return;
    }

    const existing = existingResult.rows[0];

    const updateData: Record<string, unknown> = {};

    if (req.body.room_type !== undefined) {
      const roomType = String(req.body.room_type).trim();

      if (!roomType) {
        res.status(400).json({
          success: false,
          message: "Room type cannot be empty.",
        });
        return;
      }

      updateData.room_type = roomType;
    }

    if (req.body.price_per_night !== undefined) {
      const price = Number(req.body.price_per_night);

      if (!Number.isFinite(price) || price <= 0) {
        res.status(400).json({
          success: false,
          message: "Room price must be greater than zero.",
        });
        return;
      }

      updateData.price_per_night = price;
    }

    if (req.body.description !== undefined) {
      updateData.description = String(
        req.body.description
      ).trim();
    }

    if (req.body.is_available !== undefined) {
      updateData.is_available =
        req.body.is_available === true ||
        req.body.is_available === "true";
    }

    const newPictures = getUploadedImageUrls(req);

    if (newPictures.length > 0) {
      const existingPictures = parsePictures(
        existing.pictures
      );

      // Preserve existing images and append newly uploaded ones.
      updateData.pictures = [
        ...existingPictures,
        ...newPictures,
      ];
    } else if (req.body.pictures !== undefined) {
      updateData.pictures = parsePictures(
        req.body.pictures
      );
    }

    const room = await roomService.updateRoomService(
      id,
      updateData
    );

    if (!room) {
      res.status(404).json({
        success: false,
        message: "Room not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: room,
      message: "Room updated successfully.",
    });
  } catch (error) {
    console.error("Update room error:", error);

    res.status(500).json({
      success: false,
      message: "Could not update room.",
    });
  }
};

// --------------------------------------------------
// DELETE ROOM
// --------------------------------------------------

export const deleteRoomController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({
        success: false,
        message: "Invalid room ID.",
      });
      return;
    }

    const deleted = await roomService.deleteRoomService(id);

    if (!deleted) {
      res.status(404).json({
        success: false,
        message: "Room not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Room deleted successfully.",
    });
  } catch (error) {
    console.error("Delete room error:", error);

    res.status(500).json({
      success: false,
      message: "Could not delete room.",
    });
  }
};
