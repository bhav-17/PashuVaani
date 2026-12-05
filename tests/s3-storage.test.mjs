import assert from "node:assert/strict";
import test from "node:test";

const { getS3StorageConfig, uploadToS3CompatibleStorage } = await import("../src/lib/storage/s3.ts");
const envKeys = [
  "S3_ENDPOINT",
  "S3_BUCKET",
  "S3_REGION",
  "S3_ACCESS_KEY_ID",
  "S3_SECRET_ACCESS_KEY",
  "S3_PUBLIC_BASE_URL",
];
const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));

function clearStorageEnv() {
  for (const key of envKeys) delete process.env[key];
}

function configureStorage() {
  process.env.S3_ENDPOINT = "https://account.r2.cloudflarestorage.com";
  process.env.S3_BUCKET = "pashuvaani-media";
  process.env.S3_REGION = "auto";
  process.env.S3_ACCESS_KEY_ID = "test-access-key";
  process.env.S3_SECRET_ACCESS_KEY = "test-secret-key";
  process.env.S3_PUBLIC_BASE_URL = "https://media.example.test";
}

test("returns no provider when S3 storage is not configured", () => {
  clearStorageEnv();
  assert.equal(getS3StorageConfig(), null);
});

test("rejects partial S3 configuration instead of silently falling back", () => {
  clearStorageEnv();
  process.env.S3_ENDPOINT = "https://account.r2.cloudflarestorage.com";
  assert.throws(() => getS3StorageConfig(), /partially configured/);
});

test("accepts a complete S3-compatible configuration", () => {
  configureStorage();
  const config = getS3StorageConfig();
  assert.equal(config.bucket, "pashuvaani-media");
  assert.equal(config.region, "auto");
  assert.equal(config.publicBaseUrl, "https://media.example.test");
});

test("signs and uploads an object using the S3-compatible PUT contract", async () => {
  configureStorage();
  const originalFetch = globalThis.fetch;
  let capturedUrl = "";
  let capturedInit;

  globalThis.fetch = async (input, init) => {
    capturedUrl = String(input);
    capturedInit = init;
    return new Response(null, { status: 200 });
  };

  try {
    const url = await uploadToS3CompatibleStorage({
      key: "farms/farm-hash/animals/cow-photo.webp",
      body: Buffer.from("test-image-bytes"),
      contentType: "image/webp",
    });

    assert.equal(url, "https://media.example.test/farms/farm-hash/animals/cow-photo.webp");
    assert.match(capturedUrl, /pashuvaani-media\/farms\/farm-hash\/animals\/cow-photo\.webp$/);
    assert.equal(capturedInit.method, "PUT");
    assert.equal(capturedInit.headers["Content-Type"], "image/webp");
    assert.match(capturedInit.headers.Authorization, /^AWS4-HMAC-SHA256 Credential=test-access-key\//);
    assert.match(capturedInit.headers["x-amz-content-sha256"], /^[a-f0-9]{64}$/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test.after(() => {
  for (const key of envKeys) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
});
