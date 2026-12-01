
import React, {
  useEffect,
  useMemo,
  useState,
} from "react";

import { useAppDispatch, useAppSelector } from "../../../hooks/hooks";

import {
  updateAccomodationFormField,
  addAccomodationThunk,
  updateAccomodationThunk,
  resetAccomodationForm,
  getAccomodationsThunk,
  clearAccomodationError,
} from "../../../redux/features/accomodationSlice";

import styles from "./AddAccommodationModal.module.css";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const MAX_IMAGES = 10;
const MAX_IMAGE_SIZE = 8 * 1024 * 1024;

export const AddAccommodationModal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
}) => {
  const dispatch = useAppDispatch();

  const {
    form,
    editingAccomodation,
    isLoading,
    error,
  } = useAppSelector((state) => state.accomodation);

  const [localPictures, setLocalPictures] = useState<File[]>([]);
  const [localError, setLocalError] = useState("");

  const isEditMode = Boolean(editingAccomodation);

  const previewUrls = useMemo(
    () => localPictures.map((file) => URL.createObjectURL(file)),
    [localPictures]
  );

  useEffect(() => {
    return () => {
      previewUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [previewUrls]);

  useEffect(() => {
    if (isOpen) {
      setLocalError("");
      dispatch(clearAccomodationError());
    }
  }, [isOpen, dispatch]);

  const handleInputChange = (
    event: React.ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >
  ) => {
    const { name, value } = event.target;

    dispatch(
      updateAccomodationFormField({
        field: name as keyof typeof form,
        value,
      })
    );
  };

  const handleClose = () => {
    if (isLoading) return;

    setLocalPictures([]);
    setLocalError("");

    dispatch(resetAccomodationForm());
    onClose();
  };

  const handlePictureChange = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(event.target.files || []);

    setLocalError("");

    if (localPictures.length + files.length > MAX_IMAGES) {
      setLocalError(`You can upload a maximum of ${MAX_IMAGES} images.`);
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
        `${invalidFile.name} is not a supported image or exceeds the 8 MB limit.`
      );
      event.target.value = "";
      return;
    }

    setLocalPictures((previous) => [...previous, ...files]);

    // Allows selecting the same file again after removing it.
    event.target.value = "";
  };

  const removePicture = (index: number) => {
    setLocalPictures((previous) =>
      previous.filter((_, pictureIndex) => pictureIndex !== index)
    );
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    setLocalError("");

    const token = localStorage.getItem("token");

    if (!token) {
      setLocalError("Please log in as an administrator.");
      return;
    }

    if (
      !form.name.trim() ||
      !form.description.trim() ||
      !form.address.trim() ||
      !form.province.trim()
    ) {
      setLocalError("Please complete all required fields.");
      return;
    }

    if (Number(form.star_rating) < 0 || Number(form.star_rating) > 5) {
      setLocalError("Star rating must be between 0 and 5.");
      return;
    }

    const formData = new FormData();

    formData.append("name", form.name.trim());
    formData.append("description", form.description.trim());
    formData.append("address", form.address.trim());
    formData.append("star_rating", String(form.star_rating));
    formData.append("province", form.province);

    formData.append(
      "amenities",
      JSON.stringify(
        form.amenities
          .map((item) => item.trim())
          .filter(Boolean)
      )
    );

    formData.append(
      "rooms",
      JSON.stringify(
        form.rooms
          .map((item) => item.trim())
          .filter(Boolean)
      )
    );

    localPictures.forEach((file) => {
      formData.append("pictures", file);
    });

    try {
      if (isEditMode && editingAccomodation) {
        await dispatch(
          updateAccomodationThunk({
            id: editingAccomodation.id,
            formData,
          })
        ).unwrap();
      } else {
        await dispatch(
          addAccomodationThunk(formData)
        ).unwrap();
      }

      // Refresh the actual server list.
      void dispatch(getAccomodationsThunk());

      setLocalPictures([]);
      dispatch(resetAccomodationForm());
      onClose();
    } catch (submitError) {
      setLocalError(
        typeof submitError === "string"
          ? submitError
          : "Unable to save the accommodation. Please try again."
      );
    }
  };

  if (!isOpen) return null;

  return (
    <div className={styles.modalOverlay}>
      <div
        className={styles.modalContent}
        role="dialog"
        aria-modal="true"
        aria-labelledby="accommodation-modal-title"
      >
        <header className={styles.modalHeader}>
          <div>
            <span className={styles.eyebrow}>WILDHAVEN MANAGEMENT</span>

            <h2 id="accommodation-modal-title">
              {isEditMode
                ? "Edit accommodation"
                : "Add new accommodation"}
            </h2>
          </div>

          <button
            type="button"
            className={styles.closeBtn}
            onClick={handleClose}
            disabled={isLoading}
            aria-label="Close accommodation form"
          >
            &times;
          </button>
        </header>

        {(localError || error) && (
          <div className={styles.errorMessage} role="alert">
            {localError || error}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className={styles.modalForm}
        >
          <div className={styles.inputGroup}>
            <label htmlFor="accommodation-name">
              Accommodation name *
            </label>

            <input
              id="accommodation-name"
              type="text"
              name="name"
              value={form.name}
              onChange={handleInputChange}
              required
              placeholder="e.g. Imperial Hotel"
            />
          </div>

          <div className={styles.inputGroup}>
            <label htmlFor="accommodation-description">
              Description *
            </label>

            <textarea
              id="accommodation-description"
              name="description"
              value={form.description}
              onChange={handleInputChange}
              required
              rows={4}
              placeholder="Describe the accommodation, facilities and experience..."
            />
          </div>

          <div className={styles.inputGroup}>
            <label htmlFor="accommodation-address">
              Physical address *
            </label>

            <input
              id="accommodation-address"
              type="text"
              name="address"
              value={form.address}
              onChange={handleInputChange}
              required
              placeholder="Street address and area"
            />
          </div>

          <div className={styles.row}>
            <div className={styles.inputGroup}>
              <label htmlFor="accommodation-rating">
                Star rating
              </label>

              <select
                id="accommodation-rating"
                name="star_rating"
                value={form.star_rating}
                onChange={handleInputChange}
              >
                {[1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map(
                  (rating) => (
                    <option key={rating} value={rating}>
                      {rating.toFixed(1)} Stars
                    </option>
                  )
                )}
              </select>
            </div>

            <div className={styles.inputGroup}>
              <label htmlFor="accommodation-province">
                Province *
              </label>

              <select
                id="accommodation-province"
                name="province"
                value={form.province}
                onChange={handleInputChange}
                required
              >
                <option value="">Select province</option>
                <option value="Gauteng">Gauteng</option>
                <option value="Western Cape">Western Cape</option>
                <option value="Eastern Cape">Eastern Cape</option>
                <option value="Northern Cape">Northern Cape</option>
                <option value="Limpopo">Limpopo</option>
                <option value="Mpumalanga">Mpumalanga</option>
                <option value="KwaZulu-Natal">KwaZulu-Natal</option>
                <option value="Free State">Free State</option>
              </select>
            </div>
          </div>

          <div className={styles.inputGroup}>
            <label htmlFor="accommodation-amenities">
              Amenities
            </label>

            <input
              id="accommodation-amenities"
              type="text"
              name="amenities"
              value={form.amenities.join(", ")}
              onChange={handleInputChange}
              placeholder="WiFi, swimming pool, spa, gym"
            />

            <small>Separate each amenity with a comma.</small>
          </div>

          <div className={styles.inputGroup}>
            <label htmlFor="accommodation-rooms">
              Room categories
            </label>

            <input
              id="accommodation-rooms"
              type="text"
              name="rooms"
              value={form.rooms.join(", ")}
              onChange={handleInputChange}
              placeholder="Standard, Deluxe, Suite"
            />

            <small>Separate each room category with a comma.</small>
          </div>

          <div className={styles.inputGroup}>
            <label htmlFor="accommodation-pictures">
              Photo gallery
            </label>

            <input
              id="accommodation-pictures"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={handlePictureChange}
            />

            <small>
              Maximum {MAX_IMAGES} images, 8 MB each.
              {isEditMode && " Existing photos will be retained."}
            </small>
          </div>

          {previewUrls.length > 0 && (
            <div className={styles.previewContainer}>
              <span className={styles.previewHeading}>
                New image previews
              </span>

              <div className={styles.previewGrid}>
                {previewUrls.map((url, index) => (
                  <div
                    key={`${url}-${index}`}
                    className={styles.previewItem}
                  >
                    <img
                      src={url}
                      alt={`New accommodation image ${index + 1}`}
                      className={styles.previewImage}
                    />

                    <button
                      type="button"
                      className={styles.removeImgBtn}
                      onClick={() => removePicture(index)}
                      aria-label={`Remove image ${index + 1}`}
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
              disabled={isLoading}
              className={styles.submitBtn}
            >
              {isLoading
                ? "Saving accommodation..."
                : isEditMode
                  ? "Update accommodation"
                  : "Add accommodation"}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
};
