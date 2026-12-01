
import { Router } from "express";

import {
  addRoomController,
  getAllRoomsController,
  getRoomsByAccommodationController,
  updateRoomController,
  deleteRoomController,
} from "../controllers/roomControllers";

import {
  protect,
  requireAdmin,
} from "../middleware/authMiddleware";

import { upload } from "../middleware/uploadMiddleware";

const router = Router();

// Public room retrieval.
router.get(
  "/accommodations/:accommodationId/rooms",
  getRoomsByAccommodationController
);

router.get(
  "/rooms",
  getAllRoomsController
);

// Admin room creation with Cloudinary uploads.
router.post(
  "/rooms",
  protect,
  requireAdmin,
  upload.array("pictures", 10),
  addRoomController
);

// Admin room updates with optional new photos.
router.put(
  "/rooms/:id",
  protect,
  requireAdmin,
  upload.array("pictures", 10),
  updateRoomController
);

// Admin room deletion.
router.delete(
  "/rooms/:id",
  protect,
  requireAdmin,
  deleteRoomController
);

export default router;
