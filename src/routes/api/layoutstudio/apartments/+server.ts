import type { RequestHandler } from './$types';
import { getDb } from '$lib/layoutstudio/server/db';
import { readJsonObject } from '$lib/layoutstudio/server/auth';
import { jsonNoStore, unauthorizedResponse } from '$lib/layoutstudio/server/projects';
import {
  ApartmentError,
  createApartment,
  searchApartments,
} from '$lib/layoutstudio/server/apartments';

export const GET: RequestHandler = async ({ url, locals }) => {
  if (!locals.user) return unauthorizedResponse();

  const query = url.searchParams.get('q') ?? '';
  const rawLimit = url.searchParams.get('limit');
  const parsedLimit = rawLimit ? Number(rawLimit) : 12;
  const limit = Number.isFinite(parsedLimit) ? parsedLimit : 12;

  const apartments = searchApartments(getDb(), { query, limit });
  return jsonNoStore({ apartments }, 200);
};

export const POST: RequestHandler = async ({ request, locals }) => {
  if (!locals.user) return unauthorizedResponse();

  const body = await readJsonObject(request);
  if (!body) {
    return jsonNoStore({ error: '요청 본문이 올바르지 않습니다.' }, 400);
  }

  try {
    const apartment = createApartment(getDb(), locals.user.id, {
      complexName: body.complexName as string,
      sido: body.sido as string,
      sigungu: body.sigungu as string,
      dong: body.dong as string | undefined,
      roadAddress: body.roadAddress as string | undefined,
      households: body.households as number | null | undefined,
      builtYear: body.builtYear as number | null | undefined,
      areaTypes: body.areaTypes as string[] | undefined,
    });
    return jsonNoStore({ apartment }, 201);
  } catch (err) {
    if (err instanceof ApartmentError) {
      return jsonNoStore({ error: err.message }, err.status);
    }
    throw err;
  }
};
