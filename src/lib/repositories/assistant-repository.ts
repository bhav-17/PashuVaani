import { getAppDatabase } from "../db/async-database.ts";
import { normalizeLanguageCode } from "../languages.ts";
import type {
  Animal,
  AssistantFact,
  AssistantResponse,
  LanguageCode,
  PendingAssistantAction,
  StoredAssistantTurn,
} from "../../types/animal.ts";

interface AssistantTurnRow {
  id: number;
  animal_id: number | null;
  user_text: string;
  cleaned_transcript: string | null;
  reply: string;
  language: string;
  intent: AssistantResponse["intent"];
  ai_mode: "local-nlu" | "openai" | "gemini";
  facts_json: string;
  safety_notice: string | null;
  action_status: "pending" | "confirmed" | "discarded" | null;
  pending_action_json: string | null;
  created_at: string;
  animal_name: string | null;
  animal_tag: string | null;
  animal_species: Animal["species"] | null;
  animal_breed: string | null;
  animal_gender: Animal["gender"] | null;
  animal_date_of_birth: string | null;
  animal_age_months: number | null;
  animal_weight_kg: number | null;
  animal_photo_url: string | null;
  animal_notes: string | null;
  animal_created_at: string | null;
  animal_updated_at: string | null;
}

function parseFacts(value: string): AssistantFact[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed as AssistantFact[] : [];
  } catch {
    return [];
  }
}

function parsePendingAction(value: string | null): PendingAssistantAction | null {
  if (!value) return null;
  try {
    return JSON.parse(value) as PendingAssistantAction;
  } catch {
    return null;
  }
}

function mapAnimal(row: AssistantTurnRow): Animal | null {
  if (!row.animal_id || !row.animal_name || !row.animal_tag || !row.animal_species) {
    return null;
  }
  return {
    id: row.animal_id,
    name: row.animal_name,
    tagNumber: row.animal_tag,
    species: row.animal_species,
    breed: row.animal_breed ?? "",
    gender: row.animal_gender ?? "Female",
    dateOfBirth: row.animal_date_of_birth,
    ageMonths: row.animal_age_months,
    weightKg: row.animal_weight_kg,
    photoUrl: row.animal_photo_url,
    notes: row.animal_notes,
    createdAt: row.animal_created_at ?? "",
    updatedAt: row.animal_updated_at ?? "",
  };
}

function mapTurn(row: AssistantTurnRow): StoredAssistantTurn {
  return {
    id: row.id,
    animalId: row.animal_id,
    matchedAnimal: mapAnimal(row),
    userText: row.user_text,
    cleanedTranscript: row.cleaned_transcript,
    reply: row.reply,
    language: normalizeLanguageCode(row.language),
    intent: row.intent,
    aiMode: row.ai_mode,
    facts: parseFacts(row.facts_json),
    safetyNotice: row.safety_notice,
    actionStatus: row.action_status,
    pendingAction: row.action_status === "pending"
      ? parsePendingAction(row.pending_action_json)
      : null,
    createdAt: row.created_at,
  };
}

const TURN_SELECT = `SELECT t.*, a.name AS animal_name, a.tag_number AS animal_tag,
  a.species AS animal_species, a.breed AS animal_breed, a.gender AS animal_gender,
  a.date_of_birth AS animal_date_of_birth, a.age_months AS animal_age_months,
  a.weight_kg AS animal_weight_kg, a.photo_url AS animal_photo_url,
  a.notes AS animal_notes, a.created_at AS animal_created_at,
  a.updated_at AS animal_updated_at
  FROM assistant_turns t
  LEFT JOIN animals a ON a.id = t.animal_id AND a.farm_id = t.farm_id`;

export interface SaveAssistantTurnInput {
  animalId: number | null;
  userText: string;
  cleanedTranscript: string | null;
  reply: string;
  language: LanguageCode;
  intent: AssistantResponse["intent"];
  aiMode: "local-nlu" | "openai" | "gemini";
  facts: AssistantFact[];
  safetyNotice: string | null;
  actionStatus: "pending" | "confirmed" | "discarded" | null;
  pendingAction: PendingAssistantAction | null;
}

export async function saveAssistantTurnAsync(
  input: SaveAssistantTurnInput,
  farmId: string
): Promise<number> {
  const result = await getAppDatabase().execute(
    `INSERT INTO assistant_turns (
      animal_id, user_text, cleaned_transcript, reply, language, intent, ai_mode,
      facts_json, safety_notice, action_status, pending_action_json, farm_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.animalId,
      input.userText,
      input.cleanedTranscript,
      input.reply,
      input.language,
      input.intent,
      input.aiMode,
      JSON.stringify(input.facts),
      input.safetyNotice,
      input.actionStatus,
      input.pendingAction ? JSON.stringify(input.pendingAction) : null,
      farmId,
    ]
  );
  if (result.lastInsertRowid === null) {
    throw new Error("Assistant turn was saved without a generated record ID.");
  }
  return Number(result.lastInsertRowid);
}

export type UpdateAssistantTurnInput = Partial<{
  actionStatus: "pending" | "confirmed" | "discarded" | null;
  reply: string;
  facts: AssistantFact[];
  safetyNotice: string | null;
  animalId: number | null;
  pendingAction: PendingAssistantAction | null;
}>;

export async function updateAssistantTurnAsync(
  id: number,
  patch: UpdateAssistantTurnInput,
  farmId: string
): Promise<boolean> {
  return getAppDatabase().transaction(async (transaction) => {
    const row = await transaction.queryOne<AssistantTurnRow>(
      "SELECT * FROM assistant_turns WHERE id = ? AND farm_id = ?",
      [id, farmId]
    );
    if (!row) return false;

    const result = await transaction.execute(
      `UPDATE assistant_turns
       SET action_status = ?, reply = ?, facts_json = ?, safety_notice = ?,
           animal_id = ?, pending_action_json = ?
       WHERE id = ? AND farm_id = ?`,
      [
        patch.actionStatus !== undefined ? patch.actionStatus : row.action_status,
        patch.reply !== undefined ? patch.reply : row.reply,
        patch.facts !== undefined ? JSON.stringify(patch.facts) : row.facts_json,
        patch.safetyNotice !== undefined ? patch.safetyNotice : row.safety_notice,
        patch.animalId !== undefined ? patch.animalId : row.animal_id,
        patch.pendingAction !== undefined
          ? patch.pendingAction ? JSON.stringify(patch.pendingAction) : null
          : row.pending_action_json,
        id,
        farmId,
      ]
    );
    return result.rowsAffected > 0;
  });
}

export async function listAssistantTurnsAsync(
  options: { animalId?: number; limit?: number } = {},
  farmId: string
): Promise<StoredAssistantTurn[]> {
  const where = ["t.farm_id = ?"];
  const args: (string | number)[] = [farmId];
  if (options.animalId) {
    where.push("t.animal_id = ?");
    args.push(options.animalId);
  }
  const limit = Math.min(50, Math.max(1, Math.floor(options.limit ?? 15)));
  const rows = await getAppDatabase().queryAll<AssistantTurnRow>(
    `${TURN_SELECT}
     WHERE ${where.join(" AND ")}
     ORDER BY t.id DESC LIMIT ?`,
    [...args, limit]
  );
  return rows.map(mapTurn);
}

export async function clearAssistantTurnsAsync(
  animalId: number | undefined,
  farmId: string
): Promise<number> {
  const where = ["farm_id = ?"];
  const args: (string | number)[] = [farmId];
  if (animalId) {
    where.push("animal_id = ?");
    args.push(animalId);
  }
  const result = await getAppDatabase().execute(
    `DELETE FROM assistant_turns WHERE ${where.join(" AND ")}`,
    args
  );
  return result.rowsAffected;
}
