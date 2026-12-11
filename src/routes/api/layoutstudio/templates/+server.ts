import type { RequestHandler } from './$types';
import type { Project } from '$lib/models/types';
import { getDb } from '$lib/layoutstudio/server/db';
import { readJsonObject } from '$lib/layoutstudio/server/auth';
import { jsonNoStore, unauthorizedResponse } from '$lib/layoutstudio/server/projects';
import { koreanApartmentTemplates } from '$lib/layoutstudio/koreanTemplates';
import {
  TemplateError,
  listSharedTemplates,
  publishSharedTemplate,
} from '$lib/layoutstudio/server/templates';

export const GET: RequestHandler = async () => {
  const presets = koreanApartmentTemplates.map(
    ({ id, name, areaSqm, pyeong, bayLabel, summaryKo, icon, area, tags }) => ({
      id,
      name,
      areaSqm,
      pyeong,
      bayLabel,
      summaryKo,
      icon,
      area,
      tags,
    })
  );
  const templates = listSharedTemplates(getDb());
  return jsonNoStore({ presets, templates }, 200);
};

export const POST: RequestHandler = async ({ request, locals }) => {
  if (!locals.user) return unauthorizedResponse();

  const body = await readJsonObject(request);
  if (!body) {
    return jsonNoStore({ error: '요청 본문이 올바르지 않습니다.' }, 400);
  }

  try {
    const template = publishSharedTemplate(getDb(), locals.user.id, {
      name: body.name as string,
      areaSqm: body.areaSqm as number | null | undefined,
      description: body.description as string | null | undefined,
      project: body.project as Project,
    });
    return jsonNoStore({ template }, 201);
  } catch (err) {
    if (err instanceof TemplateError) {
      return jsonNoStore({ error: err.message }, err.status);
    }
    throw err;
  }
};
