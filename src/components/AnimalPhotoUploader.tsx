"use client";

import { useRef, useState } from "react";
import { Camera, Upload } from "lucide-react";

interface AnimalPhotoUploaderProps {
  value: string;
  onChange: (url: string) => void;
}

export function AnimalPhotoUploader({
  value,
  onChange,
}: AnimalPhotoUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileSelected = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);

    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/uploads", {
        method: "POST",
        body: form,
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || "Upload failed.");
      }
      onChange(data.url);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not upload photograph."
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          onChange={handleFileSelected}
          className="sr-only"
          aria-label="Upload animal photo"
        />
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="pv-btn-secondary h-9 px-3 text-xs"
        >
          {uploading ? (
            <Upload className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          ) : (
            <Camera className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          )}
          <span>{uploading ? "Uploading" : "Upload photo"}</span>
        </button>

        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="text-xs font-medium text-[var(--ink-muted)] underline underline-offset-4 transition-colors duration-150 hover:text-[var(--negative)]"
          >
            Use default portrait
          </button>
        )}
      </div>

      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Image path or URL (e.g. /images/gauri-gir.jpg)"
        aria-label="Image path or URL"
        className="pv-input text-xs"
      />

      {error && (
        <p role="alert" className="text-xs text-[var(--negative)]">
          {error}
        </p>
      )}
    </div>
  );
}
