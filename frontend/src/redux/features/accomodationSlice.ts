
import {
  createSlice,
  createAsyncThunk,
  type PayloadAction,
} from "@reduxjs/toolkit";

import type { Accomodations } from "../../types/app.types";

const API_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:7000/api"
).replace(/\/+$/, "");

interface AccommodationForm {
  name: string;
  description: string;
  address: string;
  amenities: string[];
  star_rating: number;
  pictures: string[];
  province: string;
  rooms: string[];
}

interface AccomodationState {
  accomodationList: Accomodations[];
  form: AccommodationForm;
  editingAccomodation: Accomodations | null;
  isSuccess: boolean;
  isLoading: boolean;
  error: string | null;
}

const emptyForm: AccommodationForm = {
  name: "",
  description: "",
  address: "",
  amenities: [],
  star_rating: 1,
  pictures: [],
  province: "",
  rooms: [],
};

const initialState: AccomodationState = {
  accomodationList: [],
  form: { ...emptyForm },
  editingAccomodation: null,
  isSuccess: false,
  isLoading: false,
  error: null,
};

function parseStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map(String).map((item) => item.trim()).filter(Boolean);
  }

  if (typeof value !== "string" || !value.trim()) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(value);

    if (Array.isArray(parsed)) {
      return parsed.map(String).map((item) => item.trim()).filter(Boolean);
    }
  } catch {
    // Support comma-separated values.
  }

  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

async function readResponse(response: Response): Promise<any> {
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.message ||
      data.error ||
      `Request failed with status ${response.status}.`
    );
  }

  return data;
}

function getRequestError(error: unknown): string {
  if (error instanceof TypeError) {
    return (
      "Unable to connect to the WildHaven server. " +
      "Check your Render deployment, CORS configuration and VITE_API_URL."
    );
  }

  return error instanceof Error
    ? error.message
    : "An unexpected accommodation error occurred.";
}

function extractAccommodation(data: any): Accomodations {
  return (
    data?.accommodation ??
    data?.accomodation ??
    data
  ) as Accomodations;
}

// --------------------------------------------------
// CREATE ACCOMMODATION
// --------------------------------------------------

export const addAccomodationThunk = createAsyncThunk<
  Accomodations,
  FormData,
  { rejectValue: string }
>(
  "accomodation/addAccomodation",
  async (accomodationData, thunkAPI) => {
    try {
      const token = localStorage.getItem("token");

      if (!token) {
        return thunkAPI.rejectWithValue(
          "Please log in as an administrator."
        );
      }

      const response = await fetch(`${API_URL}/accommodations`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: accomodationData,
      });

      const data = await readResponse(response);

      return extractAccommodation(data);
    } catch (error) {
      return thunkAPI.rejectWithValue(getRequestError(error));
    }
  }
);

// --------------------------------------------------
// GET ALL ACCOMMODATIONS
// --------------------------------------------------

export const getAccomodationsThunk = createAsyncThunk<
  Accomodations[],
  void,
  { rejectValue: string }
>(
  "accomodation/getAccomodations",
  async (_, thunkAPI) => {
    try {
      const response = await fetch(`${API_URL}/accommodations`, {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
      });

      const data = await readResponse(response);

      const accommodations = Array.isArray(data)
        ? data
        : data.accommodations ?? data.accomodations ?? [];

      return accommodations as Accomodations[];
    } catch (error) {
      return thunkAPI.rejectWithValue(getRequestError(error));
    }
  }
);

// --------------------------------------------------
// UPDATE ACCOMMODATION
// --------------------------------------------------

export const updateAccomodationThunk = createAsyncThunk<
  Accomodations,
  { id: number | string; formData: FormData },
  { rejectValue: string }
>(
  "accomodation/updateAccomodation",
  async ({ id, formData }, thunkAPI) => {
    try {
      const token = localStorage.getItem("token");

      if (!token) {
        return thunkAPI.rejectWithValue(
          "Please log in as an administrator."
        );
      }

      const response = await fetch(
        `${API_URL}/accommodations/${id}`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        }
      );

      const data = await readResponse(response);

      return extractAccommodation(data);
    } catch (error) {
      return thunkAPI.rejectWithValue(getRequestError(error));
    }
  }
);

// --------------------------------------------------
// DELETE ACCOMMODATION
// --------------------------------------------------

export const deleteAccomodationThunk = createAsyncThunk<
  number,
  number,
  { rejectValue: string }
>(
  "accomodation/deleteAccomodation",
  async (id, thunkAPI) => {
    try {
      const token = localStorage.getItem("token");

      if (!token) {
        return thunkAPI.rejectWithValue(
          "Please log in as an administrator."
        );
      }

      const response = await fetch(
        `${API_URL}/accommodations/${id}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      await readResponse(response);

      return id;
    } catch (error) {
      return thunkAPI.rejectWithValue(getRequestError(error));
    }
  }
);

// --------------------------------------------------
// REDUX SLICE
// --------------------------------------------------

const accomodationSlice = createSlice({
  name: "accomodation",
  initialState,

  reducers: {
    updateAccomodationFormField: (
      state,
      action: PayloadAction<{
        field: keyof AccommodationForm;
        value: unknown;
      }>
    ) => {
      const { field, value } = action.payload;

      if (field === "star_rating") {
        state.form.star_rating = Number(value) || 1;
        return;
      }

      if (field === "amenities" || field === "rooms") {
        state.form[field] = parseStringArray(value);
        return;
      }

      if (field === "pictures") {
        state.form.pictures = parseStringArray(value);
        return;
      }

      if (
        field === "name" ||
        field === "description" ||
        field === "address" ||
        field === "province"
      ) {
        state.form[field] = String(value ?? "");
      }
    },

    setEditingAccomodation: (
      state,
      action: PayloadAction<Accomodations | null>
    ) => {
      state.editingAccomodation = action.payload;

      if (action.payload) {
        state.form = {
          name: action.payload.name ?? "",
          description: action.payload.description ?? "",
          address: action.payload.address ?? "",
          amenities: parseStringArray(action.payload.amenities),
          star_rating: Number(action.payload.star_rating) || 1,
          pictures: parseStringArray(action.payload.pictures),
          province: action.payload.province ?? "",
          rooms: parseStringArray(action.payload.rooms),
        };
      } else {
        state.form = { ...emptyForm };
      }
    },

    resetAccomodationForm: (state) => {
      state.form = { ...emptyForm };
      state.editingAccomodation = null;
      state.error = null;
      state.isSuccess = false;
      state.isLoading = false;
    },

    clearAccomodations: (state) => {
      state.accomodationList = [];
    },

    clearAccomodationError: (state) => {
      state.error = null;
    },
  },

  extraReducers: (builder) => {
    builder
      // CREATE
      .addCase(addAccomodationThunk.pending, (state) => {
        state.isLoading = true;
        state.isSuccess = false;
        state.error = null;
      })

      .addCase(addAccomodationThunk.fulfilled, (state, action) => {
        state.isLoading = false;
        state.isSuccess = true;

        const item = action.payload;

        const index = state.accomodationList.findIndex(
          (accommodation) => accommodation.id === item.id
        );

        if (index === -1) {
          state.accomodationList.unshift(item);
        } else {
          state.accomodationList[index] = item;
        }
      })

      .addCase(addAccomodationThunk.rejected, (state, action) => {
        state.isLoading = false;
        state.error =
          action.payload || "Failed to create accommodation.";
      })

      // GET ALL
      .addCase(getAccomodationsThunk.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })

      .addCase(getAccomodationsThunk.fulfilled, (state, action) => {
        state.isLoading = false;
        state.accomodationList = action.payload;
      })

      .addCase(getAccomodationsThunk.rejected, (state, action) => {
        state.isLoading = false;
        state.error =
          action.payload || "Failed to load accommodations.";
      })

      // UPDATE
      .addCase(updateAccomodationThunk.pending, (state) => {
        state.isLoading = true;
        state.isSuccess = false;
        state.error = null;
      })

      .addCase(updateAccomodationThunk.fulfilled, (state, action) => {
        state.isLoading = false;
        state.isSuccess = true;

        const updated = action.payload;

        const index = state.accomodationList.findIndex(
          (item) => item.id === updated.id
        );

        if (index !== -1) {
          state.accomodationList[index] = updated;
        } else {
          state.accomodationList.unshift(updated);
        }

        if (state.editingAccomodation?.id === updated.id) {
          state.editingAccomodation = updated;
        }
      })

      .addCase(updateAccomodationThunk.rejected, (state, action) => {
        state.isLoading = false;
        state.error =
          action.payload || "Failed to update accommodation.";
      })

      // DELETE
      .addCase(deleteAccomodationThunk.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })

      .addCase(deleteAccomodationThunk.fulfilled, (state, action) => {
        state.isLoading = false;

        state.accomodationList = state.accomodationList.filter(
          (item) => item.id !== action.payload
        );
      })

      .addCase(deleteAccomodationThunk.rejected, (state, action) => {
        state.isLoading = false;
        state.error =
          action.payload || "Failed to delete accommodation.";
      });
  },
});

export const {
  updateAccomodationFormField,
  setEditingAccomodation,
  resetAccomodationForm,
  clearAccomodations,
  clearAccomodationError,
} = accomodationSlice.actions;

export default accomodationSlice.reducer;
