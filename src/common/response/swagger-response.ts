import type {
  OpenAPIObject,
  ReferenceObject,
  ResponseObject,
  ResponsesObject,
  SchemaObject,
} from '@nestjs/swagger';

const methods = [
  'get',
  'put',
  'post',
  'delete',
  'options',
  'head',
  'patch',
  'trace',
] as const;

function isReference(
  schema: SchemaObject | ReferenceObject,
): schema is ReferenceObject {
  return '$ref' in schema;
}

function hasSuccessProperty(
  schema: SchemaObject | ReferenceObject,
  document: OpenAPIObject,
  seen = new Set<string>(),
): boolean {
  if (isReference(schema)) {
    const refPrefix = '#/components/schemas/';
    if (!schema.$ref.startsWith(refPrefix) || seen.has(schema.$ref)) {
      return false;
    }
    seen.add(schema.$ref);
    const name = schema.$ref.slice(refPrefix.length);
    const referencedSchema = document.components?.schemas?.[name];
    return referencedSchema
      ? hasSuccessProperty(referencedSchema, document, seen)
      : false;
  }

  if (schema.properties && 'success' in schema.properties) {
    return true;
  }

  return [...(schema.allOf ?? []), ...(schema.oneOf ?? [])].some((item) =>
    hasSuccessProperty(item, document, seen),
  );
}

function successEnvelope(
  statusCode: number,
  dataSchema?: SchemaObject | ReferenceObject,
): SchemaObject {
  return {
    type: 'object',
    required: ['success', 'statusCode', 'message', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true], example: true },
      statusCode: { type: 'integer', example: statusCode },
      message: {
        type: 'string',
        description: 'Thông báo được dịch theo header x-locale.',
      },
      data: dataSchema ?? {
        oneOf: [
          { type: 'object', properties: { message: { type: 'string' } } },
          {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string', nullable: true },
                message: { type: 'string', nullable: true },
              },
            },
          },
          { type: 'string' },
          { type: 'number' },
          { type: 'boolean' },
        ],
        nullable: true,
        description:
          'Payload trả về; xem schema riêng nếu endpoint có khai báo.',
      },
    },
  };
}

function errorEnvelope(): SchemaObject {
  return {
    type: 'object',
    required: ['success', 'statusCode', 'message', 'path', 'timestamp'],
    properties: {
      success: { type: 'boolean', enum: [false], example: false },
      statusCode: { type: 'integer', example: 400 },
      message: { type: 'string', example: 'Dữ liệu không hợp lệ.' },
      path: { type: 'string', example: '/users/me' },
      timestamp: {
        type: 'string',
        format: 'date-time',
        example: '2026-11-22T10:00:00.000Z',
      },
    },
  };
}

function isJsonMediaType(mediaType: string): boolean {
  return mediaType === 'application/json' || mediaType.endsWith('+json');
}

function isEventStream(content: ResponseObject['content']): boolean {
  return Object.keys(content ?? {}).some((mediaType) =>
    mediaType.includes('event-stream'),
  );
}

function isPlaceholderSchema(value: unknown): boolean {
  if (!value || typeof value !== 'object' || '$ref' in value) {
    return false;
  }

  const candidate = value as SchemaObject;
  if (
    candidate.type === 'object' &&
    !candidate.properties &&
    candidate.additionalProperties === true
  ) {
    return true;
  }

  return (
    candidate.type === 'array' &&
    isPlaceholderSchema(candidate.items)
  );
}

function wrapJsonResponse(
  response: ResponseObject,
  statusCode: number,
  document: OpenAPIObject,
  routeSchema?: RouteSchema,
): void {
  if (isEventStream(response.content)) {
    return;
  }

  if (!response.content) {
    response.content = {
      'application/json': {
        schema: successEnvelope(statusCode, routeSchema),
      },
    };
    return;
  }

  const jsonEntries = Object.entries(response.content).filter(([mediaType]) =>
    isJsonMediaType(mediaType),
  );

  if (jsonEntries.length === 0) {
    return;
  }

  for (const [, media] of jsonEntries) {
    if (media.schema && hasSuccessProperty(media.schema, document)) {
      continue;
    }
    const payloadSchema =
      routeSchema && isPlaceholderSchema(media.schema)
        ? routeSchema
        : media.schema ?? routeSchema;
    media.schema = successEnvelope(statusCode, payloadSchema);
  }
}

function documentErrorResponse(response: ResponseObject): void {
  if (!response.content) {
    response.content = {
      'application/json': { schema: errorEnvelope() },
    };
    return;
  }

  for (const [mediaType, media] of Object.entries(response.content)) {
    if (isJsonMediaType(mediaType)) {
      media.schema = errorEnvelope();
    }
  }
}

type RouteSchema = SchemaObject | ReferenceObject;

const schema = (
  properties: Record<string, SchemaObject>,
): SchemaObject => ({ type: 'object', properties });

const messageData: SchemaObject = schema({
  message: { type: 'string', example: 'Thao tác thành công.' },
});

const foodData: SchemaObject = schema({
  id: { type: 'string', format: 'uuid' },
  display_name_vi: { type: 'string', example: 'Cơm trắng' },
  display_name_en: { type: 'string', example: 'White rice' },
  kcal_per_100g: { type: 'number', example: 130 },
  protein_per_100g: { type: 'number', example: 2.7 },
  carbs_per_100g: { type: 'number', example: 28.2 },
  fat_per_100g: { type: 'number', example: 0.3 },
  image_url: { type: 'string', nullable: true },
});

const workoutData: SchemaObject = schema({
  id: { type: 'string', format: 'uuid' },
  activity_type: { type: 'string', example: 'RUNNING' },
  duration_minutes: { type: 'integer', example: 30 },
  burned_kcal: { type: 'number', example: 250 },
  date: { type: 'string', format: 'date', example: '2026-12-15' },
  logged_at: { type: 'string', format: 'date-time' },
});

const planMealData: SchemaObject = schema({
  meal_type: { type: 'string', example: 'LUNCH' },
  suggestion: { type: 'string', example: 'Cơm gạo lứt với ức gà' },
  kcal: { type: 'number', example: 620 },
  protein_g: { type: 'number', nullable: true, example: 35 },
  carbs_g: { type: 'number', nullable: true, example: 70 },
  fat_g: { type: 'number', nullable: true, example: 18 },
  status: { type: 'string', nullable: true, example: 'PENDING' },
});

const planWorkoutData: SchemaObject = schema({
  activity: { type: 'string', example: 'Đi bộ nhanh' },
  activity_type: { type: 'string', nullable: true, example: 'WALKING' },
  duration_minutes: { type: 'integer', example: 30 },
  burned_kcal: { type: 'number', nullable: true, example: 180 },
  note: { type: 'string', nullable: true },
  status: { type: 'string', nullable: true, example: 'PENDING' },
});

const planDayData: SchemaObject = schema({
  day: { type: 'integer', example: 1 },
  date: { type: 'string', format: 'date', nullable: true },
  meals: { type: 'array', items: planMealData },
  workout: { ...planWorkoutData, nullable: true },
  workouts: { type: 'array', items: planWorkoutData, nullable: true },
  tip: { type: 'string', nullable: true },
});

const planSummaryData: SchemaObject = schema({
  date: { type: 'string', format: 'date' },
  plan_id: { type: 'string', format: 'uuid' },
  planned: { type: 'object', properties: {
    kcal: { type: 'number' },
    protein_g: { type: 'number', nullable: true },
    carbs_g: { type: 'number', nullable: true },
    fat_g: { type: 'number', nullable: true },
    meals: { type: 'array', items: planMealData },
    workout: { ...planWorkoutData, nullable: true },
  } },
  actual: { type: 'object', properties: {
    kcal: { type: 'number' },
    kcal_diff: { type: 'number' },
    meals: { type: 'array', items: schema({
      meal_type: { type: 'string' },
      kcal: { type: 'number' },
      items: { type: 'array', items: { type: 'string' } },
    }) },
    workouts: { type: 'array', items: planWorkoutData },
    workout_minutes: { type: 'number' },
    water_ml: { type: 'number' },
    water_target_ml: { type: 'number' },
    weight_kg: { type: 'number', nullable: true },
  } },
  scores: { type: 'object', properties: {
    kcal: { type: 'number', nullable: true },
    workout: { type: 'number', nullable: true },
    water: { type: 'number', nullable: true },
    overall: { type: 'number', nullable: true },
  } },
  verdict: { type: 'string', enum: ['ON_TRACK', 'SLIGHTLY_OFF', 'OFF_TRACK', 'NO_DATA'] },
});

const diaryMealData: SchemaObject = schema({
  id: { type: 'string', format: 'uuid' },
  meal_type: { type: 'string', example: 'BREAKFAST' },
  meal_kcal: { type: 'number', example: 420 },
  total_protein_g: { type: 'number', nullable: true },
  total_carbs_g: { type: 'number', nullable: true },
  total_fat_g: { type: 'number', nullable: true },
  is_safe: { type: 'boolean', nullable: true },
  items: { type: 'array', items: schema({
    food_name_vi: { type: 'string' },
    estimated_kcal: { type: 'number' },
    weight_g: { type: 'number', nullable: true },
    is_allergen: { type: 'boolean' },
    warnings: { type: 'array', items: { type: 'string' } },
  }) },
});

function routeDataSchema(path: string): RouteSchema | undefined {
  if (/^\/auth\/(login|register|register\/verify-otp|refresh|google\/login)$/.test(path)) {
    return { $ref: '#/components/schemas/AuthResponseDto' };
  }
  if (path === '/users/me') {
    return { $ref: '#/components/schemas/UserMeResponseDto' };
  }
  if (path === '/users/allergies') {
    return schema({ allergies: { type: 'array', items: { type: 'string' } } });
  }
  if (path === '/users/food-preferences') {
    return schema({
      food_preferences: {
        type: 'array',
        items: schema({
          food_id: { type: 'string', format: 'uuid', nullable: true },
          food_name_vi: { type: 'string' },
          preference: { type: 'string', enum: ['LIKE', 'DISLIKE'] },
        }),
      },
    });
  }
  if (path === '/wellness/home') {
    return schema({
      date: { type: 'string', format: 'date' },
      progress: schema({
        kcal_in: { type: 'number', example: 980 },
        kcal_out: { type: 'number', example: 420 },
        water_ml: { type: 'number', example: 1250 },
        water_target_ml: { type: 'number', example: 2000 },
        kcal_target: { type: 'number', example: 1650 },
      }),
      meals: { type: 'array', items: diaryMealData },
      workouts: { type: 'array', items: workoutData },
      reminders: { type: 'array', items: schema({
        id: { type: 'string', format: 'uuid' },
        type: { type: 'string' },
        time: { type: 'string' },
        enabled: { type: 'boolean' },
      }) },
    });
  }
  if (path === '/wellness/stats') {
    return schema({
      from: { type: 'string', format: 'date' },
      to: { type: 'string', format: 'date' },
      days: { type: 'array', items: schema({
        date: { type: 'string', format: 'date' },
        kcal_in: { type: 'number' },
        kcal_out: { type: 'number' },
        water_ml: { type: 'number' },
        weight_kg: { type: 'number', nullable: true },
      }) },
      has_data: { type: 'boolean' },
      water_streak: { type: 'integer', example: 3 },
    });
  }
  if (path === '/nutrition/daily') {
    return schema({
      date: { type: 'string', format: 'date' },
      total_kcal: { type: 'number', example: 980 },
      total_protein_g: { type: 'number', example: 52 },
      total_carbs_g: { type: 'number', example: 110 },
      total_fat_g: { type: 'number', example: 30 },
      diary: {
        type: 'object',
        properties: {
          BREAKFAST: { type: 'array', items: diaryMealData },
          LUNCH: { type: 'array', items: diaryMealData },
          DINNER: { type: 'array', items: diaryMealData },
          SNACK: { type: 'array', items: diaryMealData },
          PRE_WORKOUT: { type: 'array', items: diaryMealData },
          POST_WORKOUT: { type: 'array', items: diaryMealData },
        },
      },
      warnings: { type: 'array', items: { type: 'string' } },
    });
  }
  if (path === '/nutrition/suggest' || path === '/nutrition/discover') {
    return { type: 'array', items: schema({
      food: foodData,
      score: { type: 'number', example: 0.92 },
      reasons: { type: 'array', items: { type: 'string' } },
    }) };
  }
  if (path === '/nutrition/history') {
    return { type: 'array', items: schema({
      meal_id: { type: 'string', format: 'uuid' },
      date: { type: 'string', format: 'date' },
      meal_type: { type: 'string', example: 'LUNCH' },
      meal_kcal: { type: 'number', example: 620 },
      items: { type: 'array', items: diaryMealData },
    }) };
  }
  if (path === '/nutrition/stats/weekly') {
    return { type: 'array', items: schema({
      date: { type: 'string', format: 'date' },
      total_kcal: { type: 'number' },
      total_burned_kcal: { type: 'number' },
      total_protein_g: { type: 'number' },
      total_carbs_g: { type: 'number' },
      total_fat_g: { type: 'number' },
    }) };
  }
  if (path === '/nutrition/targets') {
    return schema({
      diet_type: { type: 'string' },
      daily_kcal_target: { type: 'number' },
      target_protein_g: { type: 'number' },
      target_carbs_g: { type: 'number' },
      target_fat_g: { type: 'number' },
    });
  }
  if (path === '/foods/search' || path === '/foods/semantic-search') {
    return { type: 'array', items: foodData };
  }
  if (path === '/foods/{id}') return foodData;
  if (path === '/favorites') {
    return { type: 'array', items: foodData };
  }
  if (path === '/workouts/templates') {
    return { type: 'array', items: schema({
      code: { type: 'string', example: 'WALKING' },
      name: { type: 'string', example: 'Đi bộ nhanh' },
      activity_type: { type: 'string', example: 'WALKING' },
      description: { type: 'string', nullable: true },
      default_duration_minutes: { type: 'integer', nullable: true },
      video_url: { type: 'string', nullable: true },
    }) };
  }
  if (path === '/workouts/templates/{code}') {
    return schema({
      code: { type: 'string', example: 'WALKING' },
      name: { type: 'string', example: 'Đi bộ nhanh' },
      activity_type: { type: 'string', example: 'WALKING' },
      description: { type: 'string', nullable: true },
      video_url: { type: 'string', nullable: true },
    });
  }
  if (path === '/workouts') return { type: 'array', items: workoutData };
  if (path === '/workouts/suggest') {
    return { type: 'array', items: workoutData };
  }
  if (path === '/workouts/streak') {
    return schema({
      current_days: { type: 'integer', example: 4 },
      longest_days: { type: 'integer', example: 12 },
      today_done: { type: 'boolean', example: false },
    });
  }
  if (path === '/notifications') {
    return schema({
      items: { type: 'array', items: foodData },
      total: { type: 'integer' },
      unread_count: { type: 'integer' },
      limit: { type: 'integer' },
      offset: { type: 'integer' },
    });
  }
  if (path === '/notifications/unread-count') {
    return schema({ unread_count: { type: 'integer', example: 2 } });
  }
  if (path === '/reminders') {
    return { type: 'array', items: schema({
      id: { type: 'string', format: 'uuid' },
      type: { type: 'string', example: 'MEAL' },
      time: { type: 'string', example: '12:00' },
      enabled: { type: 'boolean', example: true },
    }) };
  }
  if (path === '/tracking') {
    return schema({
      id: { type: 'string', format: 'uuid' },
      date: { type: 'string', format: 'date' },
      notes: { type: 'string', nullable: true },
      mood: { type: 'string', nullable: true },
    });
  }
  if (path === '/reports/mine') {
    return { type: 'array', items: schema({
      id: { type: 'string', format: 'uuid' },
      target_type: { type: 'string' },
      status: { type: 'string' },
      created_at: { type: 'string', format: 'date-time' },
    }) };
  }
  if (path.startsWith('/community/posts')) {
    return path.endsWith('/comments')
      ? { type: 'array', items: schema({
          id: { type: 'string', format: 'uuid' },
          content: { type: 'string' },
          created_at: { type: 'string', format: 'date-time' },
        }) }
      : schema({
          id: { type: 'string', format: 'uuid' },
          content: { type: 'string' },
      author: { type: 'object', properties: {
        id: { type: 'string', format: 'uuid' },
        full_name: { type: 'string', nullable: true },
        avatar_url: { type: 'string', nullable: true },
      } },
          created_at: { type: 'string', format: 'date-time' },
        });
  }
  if (path === '/wellness/menu-templates') {
    return { type: 'array', items: schema({
      id: { type: 'string', format: 'uuid' },
      name: { type: 'string' },
      description: { type: 'string', nullable: true },
    }) };
  }
  if (path === '/ai/analyze-food') {
    return schema({
      foods: { type: 'array', items: schema({
        food_name_vi: { type: 'string' },
        confidence: { type: 'number', example: 0.94 },
        estimated_weight_g: { type: 'number', nullable: true },
        estimated_kcal: { type: 'number', nullable: true },
        warnings: { type: 'array', items: { type: 'string' } },
      }) },
      allergy_warnings: { type: 'array', items: { type: 'string' } },
    });
  }
  if (path === '/ai/suggest-plan') {
    return schema({
      title: { type: 'string' },
      date_from: { type: 'string', format: 'date' },
      date_to: { type: 'string', format: 'date' },
      days: { type: 'array', items: planDayData },
    });
  }
  if (path === '/ai/conversations') {
    return { type: 'array', items: schema({
      id: { type: 'string', format: 'uuid' },
      title: { type: 'string', nullable: true },
      updated_at: { type: 'string', format: 'date-time' },
    }) };
  }
  if (path === '/ai/conversations/{id}') {
    return schema({
      id: { type: 'string', format: 'uuid' },
      messages: { type: 'array', items: schema({
        id: { type: 'string', format: 'uuid' },
        role: { type: 'string', enum: ['user', 'assistant'] },
        content: { type: 'string' },
        created_at: { type: 'string', format: 'date-time' },
      }) },
    });
  }
  if (path === '/nutrition/plans') {
    return { type: 'array', items: schema({
      id: { type: 'string', format: 'uuid' },
      title: { type: 'string' },
      status: { type: 'string', example: 'ACTIVE' },
      date_from: { type: 'string', format: 'date' },
      date_to: { type: 'string', format: 'date' },
    }) };
  }
  if (path === '/nutrition/plans/templates') {
    return { type: 'array', items: schema({
      id: { type: 'string', format: 'uuid' },
      title: { type: 'string' },
      description: { type: 'string', nullable: true },
      duration_days: { type: 'integer', nullable: true },
    }) };
  }
  if (path.includes('/plans')) {
    return schema({
      id: { type: 'string', format: 'uuid', nullable: true },
      status: { type: 'string', example: 'ACTIVE' },
      date: { type: 'string', format: 'date', nullable: true },
      days: { type: 'array', items: planDayData },
      meals: { type: 'array', items: diaryMealData },
      workouts: { type: 'array', items: workoutData },
      summary: { ...planSummaryData, nullable: true },
    });
  }
  if (path.includes('/read') || path.includes('/logout') || path.includes('/viewed')) {
    return messageData;
  }
  return undefined;
}

function normalizeSuccessResponses(
  responses: ResponsesObject,
): void {
  if (responses['200']) {
    return;
  }

  const successEntry = Object.entries(responses).find(([status, response]) => {
    const code = Number(status);
    return (
      code >= 200 &&
      code < 300 &&
      code !== 204 &&
      response !== undefined &&
      !('$ref' in response)
    );
  });

  if (!successEntry) {
    return;
  }

  const [, candidate] = successEntry;
  if (!candidate || '$ref' in candidate) {
    return;
  }

  const response: ResponseObject = candidate;
  responses['200'] = {
    ...response,
    description: response.description ?? 'Thành công.',
  };

  // 201/202... không còn là public contract sau khi runtime đã normalize về 200.
  for (const [status] of Object.entries(responses)) {
    const code = Number(status);
    if (code >= 201 && code < 300 && code !== 204) {
      delete responses[status];
    }
  }
}

export function addResponseSchemas(document: OpenAPIObject): void {
  for (const [path, pathItem] of Object.entries(document.paths)) {
    for (const method of methods) {
      const operation = pathItem[method];
      if (!operation) {
        continue;
      }

      normalizeSuccessResponses(operation.responses);

      for (const [status, response] of Object.entries(operation.responses)) {
        if (!response || '$ref' in response) {
          continue;
        }

        const statusCode = Number(status);
        if (statusCode >= 200 && statusCode < 300 && statusCode !== 204) {
          wrapJsonResponse(response, statusCode, document, routeDataSchema(path));
        } else if (status === 'default' || statusCode >= 400) {
          documentErrorResponse(response);
        }
      }
    }
  }
}
