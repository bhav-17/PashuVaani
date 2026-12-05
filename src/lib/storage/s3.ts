import { createHash, createHmac } from "node:crypto";

export interface S3StorageConfig {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBaseUrl: string;
}

export function getS3StorageConfig(): S3StorageConfig | null {
  const values = {
    endpoint: process.env.S3_ENDPOINT?.trim() ?? "",
    bucket: process.env.S3_BUCKET?.trim() ?? "",
    region: process.env.S3_REGION?.trim() || "auto",
    accessKeyId: process.env.S3_ACCESS_KEY_ID?.trim() ?? "",
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY?.trim() ?? "",
    publicBaseUrl: process.env.S3_PUBLIC_BASE_URL?.trim() ?? "",
  };

  const required = [
    values.endpoint,
    values.bucket,
    values.accessKeyId,
    values.secretAccessKey,
    values.publicBaseUrl,
  ];
  if (required.every((value) => !value)) return null;
  if (required.some((value) => !value)) {
    throw new Error(
      "S3 storage is only partially configured. Set S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, and S3_PUBLIC_BASE_URL."
    );
  }

  const endpoint = new URL(values.endpoint);
  if (process.env.NODE_ENV === "production" && endpoint.protocol !== "https:") {
    throw new Error("S3_ENDPOINT must use HTTPS in production.");
  }

  const publicBase = new URL(values.publicBaseUrl);
  if (publicBase.protocol !== "https:" && process.env.NODE_ENV === "production") {
    throw new Error("S3_PUBLIC_BASE_URL must use HTTPS in production.");
  }

  return { ...values };
}

function sha256(value: Buffer | string): string {
  return createHash("sha256").update(value).digest("hex");
}

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac("sha256", key).update(value).digest();
}

function encodeKey(key: string): string {
  return key.split("/").map((part) => encodeURIComponent(part)).join("/");
}

function buildPublicObjectUrl(publicBaseUrl: string, key: string): string {
  return `${publicBaseUrl.replace(/\/+$/, "")}/${encodeKey(key)}`;
}

export async function uploadToS3CompatibleStorage(params: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<string> {
  const config = getS3StorageConfig();
  if (!config) throw new Error("S3-compatible object storage is not configured.");

  const endpoint = new URL(config.endpoint);
  const basePath = endpoint.pathname.replace(/\/+$/, "");
  const canonicalUri = `${basePath}/${encodeURIComponent(config.bucket)}/${encodeKey(params.key)}`;
  endpoint.pathname = canonicalUri;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256(params.body);
  const host = endpoint.host;
  const canonicalHeaders =
    `content-type:${params.contentType}\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [
    "PUT",
    endpoint.pathname,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const scope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256(Buffer.from(canonicalRequest)),
  ].join("\n");

  const dateKey = hmac(`AWS4${config.secretAccessKey}`, dateStamp);
  const regionKey = hmac(dateKey, config.region);
  const serviceKey = hmac(regionKey, "s3");
  const signingKey = hmac(serviceKey, "aws4_request");
  const signature = createHmac("sha256", signingKey)
    .update(stringToSign)
    .digest("hex");

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const response = await fetch(endpoint, {
    method: "PUT",
    headers: {
      Authorization: authorization,
      "Content-Type": params.contentType,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
    },
    body: new Uint8Array(params.body),
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    throw new Error(`Object storage upload failed with status ${response.status}.`);
  }

  return buildPublicObjectUrl(config.publicBaseUrl, params.key);
}
