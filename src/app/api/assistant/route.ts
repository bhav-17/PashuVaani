import { NextResponse } from "next/server";
import {
  getActiveAiMode,
  isOpenAiTranscriptionAvailable,
} from "@/lib/assistant/ai-provider";
import {
  executeConfirmedAssistantAction,
  interpretAssistantMessage,
} from "@/lib/assistant/engine";
import { badRequest, ok, serverError } from "@/lib/http";
import { normalizeLanguageCode } from "@/lib/languages";
import {
  listAnimals,
  saveAssistantTurn,
  updateAssistantTurn,
} from "@/lib/repositories/farm-repository";
import type { PendingAssistantAction } from "@/types/animal";
import { requireFarmPermission } from "@/lib/auth/guards";
import { hasFarmPermission, type FarmPermission } from "@/lib/auth/permissions";

export const runtime = "nodejs";

const ACTION_PERMISSION: Record<PendingAssistantAction["type"], FarmPermission> = {
  log_health: "health:write",
  log_milk: "milk:write",
  create_reminder: "reminders:write",
};

function canExecuteAction(
  role: "owner" | "manager" | "worker" | "vet",
  action: unknown
): action is PendingAssistantAction {
  if (!action || typeof action !== "object" || !("type" in action)) return false;
  const type = (action as { type?: unknown }).type;
  if (type !== "log_health" && type !== "log_milk" && type !== "create_reminder") return false;
  return hasFarmPermission(role, ACTION_PERMISSION[type]);
}

export async function GET() {
  try {
    const auth = await requireFarmPermission("assistant:use");
    if (!auth.ok) return auth.response;
    const animals = listAnimals(undefined, auth.context.farm.id);
    return ok({
      aiMode: getActiveAiMode(),
      hdTranscriptionAvailable: isOpenAiTranscriptionAvailable(),
      animalsCount: animals.length,
      animals: animals.map((a) => ({
        id: a.id,
        name: a.name,
        tagNumber: a.tagNumber,
        species: a.species,
        breed: a.breed,
        photoUrl: a.photoUrl,
      })),
    });
  } catch (err) {
    return serverError(err);
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireFarmContext();
    if (!auth.ok) return auth.response;
    const body = (await request.json()) as Record<string, unknown>;
    const language = normalizeLanguageCode(body.language);

    if (typeof body.discardTurnId === "number" && body.discardTurnId > 0) {
      updateAssistantTurn(body.discardTurnId, { actionStatus: "discarded", pendingAction: null }, auth.context.farm.id);
      return ok({ discarded: true });
    }

    if (typeof body.updatePendingTurnId === "number" && body.updatePendingTurnId > 0) {
      if (!canExecuteAction(auth.context.farm.role, body.pendingAction)) {
        return NextResponse.json(
          { error: "You do not have permission to prepare this assistant action." },
          { status: 403 }
        );
      }
      updateAssistantTurn(body.updatePendingTurnId, {
        actionStatus: "pending",
        pendingAction: body.pendingAction,
      }, auth.context.farm.id);
      return ok({ updated: true });
    }
    if (body.confirmAction && typeof body.confirmAction === "object") {
      if (!canExecuteAction(auth.context.farm.role, body.confirmAction)) {
        return NextResponse.json(
          { error: "You do not have permission to execute this assistant action." },
          { status: 403 }
        );
      }
      const result = executeConfirmedAssistantAction({
        action: body.confirmAction as PendingAssistantAction,
        language,
        replaceExisting: Boolean(body.replaceExisting),
        farmId: auth.context.farm.id,
      });
      if (typeof body.turnId === "number" && body.turnId > 0) {
        updateAssistantTurn(body.turnId, {
          actionStatus: result.executed ? "confirmed" : "pending",
          reply: result.reply,
          facts: result.facts,
          safetyNotice: result.safetyNotice,
          animalId: result.matchedAnimal?.id ?? null,
          pendingAction: result.executed ? null : result.pendingAction,
        }, auth.context.farm.id);
      }
      return ok(result);
    }

    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!message) {
      return badRequest("Please speak or type a message for PashuVaani.");
    }

    const alternatives = Array.isArray(body.alternatives)
      ? body.alternatives.filter(
          (item): item is string =>
            typeof item === "string" && item.trim().length > 0
        )
      : undefined;

    const focusAnimalId =
      typeof body.focusAnimalId === "number" && body.focusAnimalId > 0
        ? body.focusAnimalId
        : undefined;

    const response = await interpretAssistantMessage({
      message,
      alternatives,
      language,
      focusAnimalId,
      farmId: auth.context.farm.id,
    });

    const turnId = saveAssistantTurn({
      animalId: response.matchedAnimal?.id ?? focusAnimalId ?? null,
      userText: message,
      cleanedTranscript: response.cleanedTranscript ?? null,
      reply: response.reply,
      language: response.language,
      intent: response.intent,
      aiMode: response.aiMode,
      facts: response.facts,
      safetyNotice: response.safetyNotice,
      actionStatus: response.pendingAction ? "pending" : null,
      pendingAction: response.pendingAction,
    }, auth.context.farm.id);

    return ok({ ...response, turnId });
  } catch (err) {
    return serverError(err);
  }
}
