import type { RequestHandler } from './$types';
import type { Project } from '$lib/models/types';
import { getDb } from '$lib/layoutstudio/server/db';
import { readJsonObject } from '$lib/layoutstudio/server/auth';
import {
  isValidProjectId,
  jsonNoStore,
  unauthorizedResponse,
} from '$lib/layoutstudio/server/projects';
import {
  ApartmentError,
  getApartmentWithFloorplans,
  registerApartmentFloorplan,
} from '$lib/layoutstudio/server/apartments';

export const GET: RequestHandler = async ({ params, locals }) => {
  if (!locals.user) return unauthorizedResponse();
  if (!isValidProjectId(params.id)) {
    return jsonNoStore({ error: '유효하지 않은 단지 ID입니다.' }, 400);
  }

  const data = getApartmentWithFloorplans(getDb(), params.id);
  if (!data) {
    return jsonNoStore({ error: '아파트 단지를 찾을 수 없습니다.' }, 404);
  }
  return jsonNoStore(data, 200);
};

export const POST: RequestHandler = async ({ params, request, locals }) => {
  if (!locals.user) return unauthorizedResponse();
  if (!isValidProjectId(params.id)) {
    return jsonNoStore({ error: '유효하지 않은 단지 ID입니다.' }, 400);
  }

  const body = await readJsonObject(request);
  if (!body) {
    return jsonNoStore({ error: '요청 본문이 올바르지 않습니다.' }, 400);
  }

  try {
    const floorplan = registerApartmentFloorplan(getDb(), locals.user.id, params.id, {
      areaLabel: body.areaLabel as string,
      areaSqm: body.areaSqm as number,
      bayLabel: body.bayLabel as string | undefined,
      project: body.project as Project,
    });
    return jsonNoStore({ floorplan }, 201);
  } catch (err) {
    if (err instanceof ApartmentError) {
      return jsonNoStore({ error: err.message }, err.status);
    }
    throw err;
  }
};
