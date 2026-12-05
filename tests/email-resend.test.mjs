import assert from "node:assert/strict";
import test from "node:test";

const { sendTransactionalEmail, EmailDeliveryError, EmailDeliveryNotConfiguredError } =
  await import("../src/lib/email/resend.ts");

const originalKey = process.env.RESEND_API_KEY;
const originalFrom = process.env.RESEND_FROM_EMAIL;

function configureEmail() {
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.RESEND_FROM_EMAIL = "PashuVaani <noreply@example.com>";
}

test("requires provider credentials without making a network request", async () => {
  delete process.env.RESEND_API_KEY;
  delete process.env.RESEND_FROM_EMAIL;
  await assert.rejects(
    () => sendTransactionalEmail({ to: "farmer@example.com", subject: "Verify", html: "<p>Verify</p>", text: "Verify" }),
    EmailDeliveryNotConfiguredError
  );
});

test("sends a transactional email through Resend", async () => {
  configureEmail();
  let requestUrl = "";
  let requestInit;

  const result = await sendTransactionalEmail(
    { to: "farmer@example.com", subject: "Verify your email", html: "<p>Verify</p>", text: "Verify" },
    async (url, init) => {
      requestUrl = String(url);
      requestInit = init;
      return Response.json({ id: "email_123" }, { status: 200 });
    }
  );

  assert.equal(requestUrl, "https://api.resend.com/emails");
  assert.equal(requestInit.method, "POST");
  assert.equal(requestInit.headers.Authorization, "Bearer re_test_key");
  assert.deepEqual(JSON.parse(requestInit.body), {
    from: "PashuVaani <noreply@example.com>",
    to: ["farmer@example.com"],
    subject: "Verify your email",
    html: "<p>Verify</p>",
    text: "Verify",
  });
  assert.deepEqual(result, { id: "email_123" });
});

test("does not expose provider response details on delivery failure", async () => {
  configureEmail();
  await assert.rejects(
    () => sendTransactionalEmail(
      { to: "farmer@example.com", subject: "Verify", html: "<p>Verify</p>", text: "Verify" },
      async () => new Response("private provider diagnostics", { status: 401 })
    ),
    (error) => error instanceof EmailDeliveryError && !error.message.includes("private provider diagnostics")
  );
});

test("rejects malformed provider success responses", async () => {
  configureEmail();
  await assert.rejects(
    () => sendTransactionalEmail(
      { to: "farmer@example.com", subject: "Verify", html: "<p>Verify</p>", text: "Verify" },
      async () => Response.json({ ok: true })
    ),
    EmailDeliveryError
  );
});

test.after(() => {
  if (originalKey === undefined) delete process.env.RESEND_API_KEY;
  else process.env.RESEND_API_KEY = originalKey;
  if (originalFrom === undefined) delete process.env.RESEND_FROM_EMAIL;
  else process.env.RESEND_FROM_EMAIL = originalFrom;
});
