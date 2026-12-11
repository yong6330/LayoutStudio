import type { RequestHandler } from './$types';
import { getDb } from '$lib/layoutstudio/server/db';
import {
  isValidProjectId,
  jsonNoStore,
  unauthorizedResponse,
} from '$lib/layoutstudio/server/projects';
import {
  ApartmentError,
  deleteApartmentFloorplan,
} from '$lib/layoutstudio/server/apartments';

export const DELETE: RequestHandler = async ({ params, locals }) => {
  if (!locals.user) return unauthorizedResponse();
  if (!isValidProjectId(params.id) || !isValidProjectId(params.floorplanId)) {
    return jsonNoStore({ error: '유효하지 않은 ID입니다.' }, 400);
  }

  try {
    deleteApartmentFloorplan(getDb(), locals.user.id, params.floorplanId, params.id);
    return jsonNoStore({ ok: true }, 200);
  } catch (err) {
    if (err instanceof ApartmentError) {
      return jsonNoStore({ error: err.message }, err.status);
    }
    throw err;
  }
};
