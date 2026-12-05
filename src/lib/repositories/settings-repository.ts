import { getAppDatabase } from "../db/async-database.ts";
import { normalizeLanguageCode } from "../languages.ts";
import type { FarmSettings, LanguageCode } from "../../types/animal.ts";

interface SettingsRow {
  farm_name: string;
  farmer_name: string;
  village_location: string;
  default_language: string;
  speech_enabled: number;
  updated_at: string;
}

export async function getFarmSettingsAsync(farmId: string): Promise<FarmSettings> {
  const row = await getAppDatabase().queryOne<SettingsRow>(
    `SELECT f.name AS farm_name, fp.farmer_name, f.location AS village_location,
            fp.default_language, fp.speech_enabled, fp.updated_at
     FROM farms f
     JOIN farm_profiles fp ON fp.farm_id = f.id
     WHERE f.id = ?`,
    [farmId]
  );

  if (!row) throw new Error("Farm settings were not found for the active farm.");
  return {
    farmName: row.farm_name,
    farmerName: row.farmer_name,
    villageLocation: row.village_location,
    defaultLanguage: normalizeLanguageCode(row.default_language),
    speechEnabled: Boolean(row.speech_enabled),
    updatedAt: row.updated_at,
  };
}

export async function updateFarmSettingsAsync(
  input: {
    farmName: string;
    farmerName: string;
    villageLocation: string;
    defaultLanguage: LanguageCode;
    speechEnabled: boolean;
  },
  farmId: string
): Promise<FarmSettings> {
  await getAppDatabase().transaction(async (transaction) => {
    const result = await transaction.execute(
      "UPDATE farms SET name = ?, location = ?, updated_at = datetime('now') WHERE id = ?",
      [input.farmName, input.villageLocation, farmId]
    );
    if (result.rowsAffected !== 1) {
      throw new Error("Farm settings were not found for the active farm.");
    }

    const profile = await transaction.execute(
      `UPDATE farm_profiles
       SET farmer_name = ?, default_language = ?, speech_enabled = ?, updated_at = datetime('now')
       WHERE farm_id = ?`,
      [input.farmerName, input.defaultLanguage, input.speechEnabled ? 1 : 0, farmId]
    );
    if (profile.rowsAffected !== 1) {
      throw new Error("Farm profile was not found for the active farm.");
    }
  });

  return getFarmSettingsAsync(farmId);
}
