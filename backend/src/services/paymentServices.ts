
interface InitializePaymentPayload {
  email: string;
  amount: number;
  currency?: string;
  reference: string;
  metadata?: Record<string, unknown>;
}

interface PaystackResponse {
  status: boolean;
  message: string;
  data?: {
    authorization_url: string;
    access_code: string;
    reference: string;
  };
}

const PAYSTACK_API = "https://api.paystack.co";

function getPaystackSecret(): string {
  const secret = process.env.SECRET_KEY_PAYSTACK_API;

  if (!secret) {
    throw new Error(
      "Paystack secret key is missing from backend environment variables."
    );
  }

  return secret;
}

function getFrontendUrl(): string {
  const frontendUrl = process.env.FRONTEND_URL;

  if (!frontendUrl) {
    throw new Error(
      "FRONTEND_URL is missing from backend configuration."
    );
  }

  return frontendUrl.replace(/\/+$/, "");
}

async function readPaystackResponse(response: Response): Promise<any> {
  const result = await response.json().catch(() => null);

  if (!response.ok || !result?.status) {
    console.error("Paystack API error:", {
      status: response.status,
      message: result?.message,
    });

    throw new Error(
      result?.message || "Paystack could not complete the request."
    );
  }

  return result.data;
}

// --------------------------------------------------
// INITIALIZE TRANSACTION
// --------------------------------------------------

export const initializePaystackTransaction = async (
  payload: InitializePaymentPayload
) => {
  const secret = getPaystackSecret();

  if (
    !payload.email ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)
  ) {
    throw new Error("A valid customer email is required.");
  }

  if (
    !Number.isFinite(payload.amount) ||
    payload.amount <= 0
  ) {
    throw new Error("A valid payment amount is required.");
  }

  if (!payload.reference?.trim()) {
    throw new Error("A unique payment reference is required.");
  }

  const amountInCents = Math.round(payload.amount * 100);

  if (amountInCents <= 0) {
    throw new Error("Invalid payment amount.");
  }

  const callbackUrl = `${getFrontendUrl()}/payment-success`;

  const response = await fetch(
    `${PAYSTACK_API}/transaction/initialize`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        email: payload.email.trim(),
        amount: amountInCents,
        currency: payload.currency || "ZAR",
        reference: payload.reference,
        callback_url: callbackUrl,
        metadata: payload.metadata || {},
      }),
    }
  );

  const data = await readPaystackResponse(response);

  if (
    !data?.authorization_url ||
    !data?.reference ||
    !data?.access_code
  ) {
    throw new Error(
      "Paystack returned incomplete checkout information."
    );
  }

  return {
    authorization_url: data.authorization_url,
    access_code: data.access_code,
    reference: data.reference,
  };
};

// --------------------------------------------------
// VERIFY TRANSACTION
// --------------------------------------------------

export const verifyPaystackTransaction = async (
  reference: string
) => {
  const secret = getPaystackSecret();

  if (!reference?.trim()) {
    throw new Error("A transaction reference is required.");
  }

  const response = await fetch(
    `${PAYSTACK_API}/transaction/verify/${encodeURIComponent(reference)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secret}`,
        Accept: "application/json",
      },
    }
  );

  return readPaystackResponse(response);
};
