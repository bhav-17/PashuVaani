export interface TransactionalEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailDeliveryResult {
  id: string;
}

export class EmailDeliveryNotConfiguredError extends Error {
  constructor() {
    super("Email delivery is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL.");
    this.name = "EmailDeliveryNotConfiguredError";
  }
}

export class EmailDeliveryError extends Error {
  constructor(message = "The email provider could not accept the message.") {
    super(message);
    this.name = "EmailDeliveryError";
  }
}

export async function sendTransactionalEmail(
  message: TransactionalEmail,
  fetcher: typeof fetch = fetch
): Promise<EmailDeliveryResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();

  if (!apiKey || !from) throw new EmailDeliveryNotConfiguredError();
  if (!message.to.trim() || !message.subject.trim() || !message.html.trim() || !message.text.trim()) {
    throw new EmailDeliveryError("Email recipient, subject, HTML, and text content are required.");
  }

  let response: Response;
  try {
    response = await fetcher("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
      cache: "no-store",
    });
  } catch {
    throw new EmailDeliveryError("Could not reach the email provider.");
  }

  if (!response.ok) {
    throw new EmailDeliveryError();
  }

  const result = (await response.json().catch(() => null)) as { id?: unknown } | null;
  if (!result || typeof result.id !== "string" || !result.id) {
    throw new EmailDeliveryError("The email provider returned an invalid response.");
  }

  return { id: result.id };
}
