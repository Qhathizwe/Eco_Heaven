
import React, {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  useDispatch,
  useSelector,
} from "react-redux";

import {
  type AppDispatch,
  type RootState,
} from "../../../store";

import {
  addRoomThunk,
  updateRoomThunk,
  resetRoomForm,
} from "../../../redux/features/roomSlice";

import styles from "./addRoomModal.module.css";

interface AddRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  accommodationId: number | string;
}

const MAX_IMAGES = 10;
const MAX_IMAGE_SIZE = 8 * 1024 * 1024;

export const AddRoomModal: React.FC<AddRoomModalProps> = ({
  isOpen,
  onClose,
  accommodationId,
}) => {
  const dispatch = useDispatch<AppDispatch>();

  const {
    editingRoom,
    isLoading,
    error,
  } = useSelector((state: RootState) => state.room);

  const [roomType, setRoomType] = useState("");
  const [pricePerNight, setPricePerNight] = useState("");
  const [description, setDescription] = useState("");
  const [isAvailable, setIsAvailable] = useState(true);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [localError, setLocalError] = useState("");

  const previewUrls = useMemo(
    () => imageFiles.map((file) => URL.createObjectURL(file)),
    [imageFiles]
  );

  useEffect(() => {
    return () => {
      previewUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [previewUrls]);

  useEffect(() => {
    if (!isOpen) return;

    setLocalError("");
    setImageFiles([]);

    if (editingRoom) {
      setRoomType(editingRoom.room_type);
      setPricePerNight(
        String(editingRoom.price_per_night)
      );
      setDescription(editingRoom.description);
      setIsAvailable(editingRoom.is_available);
    } else {
      setRoomType("");
      setPricePerNight("");
      setDescription("");
      setIsAvailable(true);
    }
  }, [editingRoom, isOpen]);

  const handleClose = () => {
    if (isLoading) return;

    setImageFiles([]);
    setLocalError("");

    dispatch(resetRoomForm());
    onClose();
  };

  const handleImageChange = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(event.target.files || []);

    setLocalError("");

    if (imageFiles.length + files.length > MAX_IMAGES) {
      setLocalError(
        `You can upload a maximum of ${MAX_IMAGES} room photos.`
      );

      event.target.value = "";
      return;
    }

    const invalidFile = files.find(
      (file) =>
        !file.type.startsWith("image/") ||
        file.size > MAX_IMAGE_SIZE
    );

    if (invalidFile) {
      setLocalError(
        `${invalidFile.name} is invalid or larger than 8 MB.`
      );

      event.target.value = "";
      return;
    }

    setImageFiles((previous) => [
      ...previous,
      ...files,
    ]);

    event.target.value = "";
  };

  const removeImage = (index: number) => {
    setImageFiles((previous) =>
      previous.filter((_, imageIndex) => imageIndex !== index)
    );
  };

  const handleSubmit = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    setLocalError("");

    if (!roomType.trim()) {
      setLocalError("Please enter a room type.");
      return;
    }

    if (
      !Number.isFinite(Number(pricePerNight)) ||
      Number(pricePerNight) <= 0
    ) {
      setLocalError("Please enter a valid price greater than zero.");
      return;
    }

    if (!description.trim()) {
      setLocalError("Please enter a room description.");
      return;
    }

    const roomRecord = editingRoom as
      | (NonNullable<typeof editingRoom> & {
          accommodation_id?: number;
        })
      | null;

    const targetAccommodationId = Number(
      roomRecord?.accommodation_id ??
      roomRecord?.accomodation_id ??
      accommodationId
    );

    if (
      !Number.isInteger(targetAccommodationId) ||
      targetAccommodationId <= 0
    ) {
      setLocalError("Please select a valid accommodation.");
      return;
    }

    const formData = new FormData();

    formData.append(
      "accommodation_id",
      String(targetAccommodationId)
    );

    formData.append("room_type", roomType.trim());

    formData.append(
      "price_per_night",
      String(Number(pricePerNight))
    );

    formData.append(
      "description",
      description.trim()
    );

    formData.append(
      "is_available",
      String(isAvailable)
    );

    imageFiles.forEach((file) => {
      formData.append("pictures", file);
    });

    try {
      if (editingRoom) {
        await dispatch(
          updateRoomThunk({
            id: editingRoom.id,
            formData,
          })
        ).unwrap();
      } else {
        await dispatch(
          addRoomThunk(formData)
        ).unwrap();
      }

      dispatch(resetRoomForm());
      setImageFiles([]);
      onClose();
    } catch (submitError) {
      setLocalError(
        typeof submitError === "string"
          ? submitError
          : "Unable to save the room. Please try again."
      );
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className={styles.modalOverlay}
      onClick={handleClose}
    >
      <div
        className={styles.modalContent}
        role="dialog"
        aria-modal="true"
        aria-labelledby="room-modal-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className={styles.modalHeader}>
          <div>
            <span className={styles.eyebrow}>
              WILDHAVEN ROOM MANAGEMENT
            </span>

            <h2 id="room-modal-title">
              {editingRoom
                ? "Edit room profile"
                : "Add a new room"}
            </h2>
          </div>

          <button
            type="button"
            className={styles.closeBtn}
            onClick={handleClose}
            disabled={isLoading}
            aria-label="Close room form"
          >
            &times;
          </button>
        </header>

        <form
          onSubmit={handleSubmit}
          className={styles.modalForm}
        >
          {!editingRoom && (
            <div className={styles.contextAlert}>
              Adding a room to accommodation:
              {" "}
              <strong>#{accommodationId}</strong>
            </div>
          )}

          {(localError || error) && (
            <div className={styles.errorMessage} role="alert">
              {localError || error}
            </div>
          )}

          <div className={styles.formGroup}>
            <label htmlFor="roomType">
              Room type *
            </label>

            <input
              type="text"
              id="roomType"
              value={roomType}
              onChange={(event) =>
                setRoomType(event.target.value)
              }
              required
              placeholder="e.g. Luxury Honeymoon Suite"
            />
          </div>

          <div className={styles.formRow}>
            <div className={styles.formGroup}>
              <label htmlFor="pricePerNight">
                Price per night (ZAR) *
              </label>

              <input
                type="number"
                id="pricePerNight"
                min="0.01"
                step="0.01"
                value={pricePerNight}
                onChange={(event) =>
                  setPricePerNight(event.target.value)
                }
                required
                placeholder="1450.00"
              />
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="isAvailable">
                Availability
              </label>

              <select
                id="isAvailable"
                value={String(isAvailable)}
                onChange={(event) =>
                  setIsAvailable(event.target.value === "true")
                }
              >
                <option value="true">
                  Available for booking
                </option>

                <option value="false">
                  Closed / Maintenance
                </option>
              </select>
            </div>
          </div>

          <div className={styles.formGroup}>
            <label htmlFor="description">
              Room description *
            </label>

            <textarea
              id="description"
              value={description}
              onChange={(event) =>
                setDescription(event.target.value)
              }
              required
              rows={4}
              placeholder="Describe the room, bed configuration, views and facilities..."
            />
          </div>

          <div className={styles.formGroup}>
            <label htmlFor="pictures">
              Room photo gallery
            </label>

            <input
              type="file"
              id="pictures"
              multiple
              accept="image/jpeg,image/png,image/webp"
              onChange={handleImageChange}
              className={styles.fileInput}
            />

            <small className={styles.hintText}>
              Maximum {MAX_IMAGES} new images, 8 MB each.
              {editingRoom &&
                " Existing room photos will be retained."}
            </small>
          </div>

          {previewUrls.length > 0 && (
            <div className={styles.previewContainer}>
              <strong>New photo previews</strong>

              <div className={styles.previewGrid}>
                {previewUrls.map((url, index) => (
                  <div
                    key={`${url}-${index}`}
                    className={styles.previewItem}
                  >
                    <img
                      src={url}
                      alt={`Room preview ${index + 1}`}
                    />

                    <button
                      type="button"
                      onClick={() => removeImage(index)}
                      aria-label={`Remove photo ${index + 1}`}
                    >
                      &times;
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <footer className={styles.modalFooter}>
            <button
              type="button"
              className={styles.cancelBtn}
              onClick={handleClose}
              disabled={isLoading}
            >
              Cancel
            </button>

            <button
              type="submit"
              className={styles.submitBtn}
              disabled={isLoading}
            >
              {isLoading
                ? "Saving room..."
                : editingRoom
                  ? "Update room"
                  : "Add room"}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
};
