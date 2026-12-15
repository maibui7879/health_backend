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
          { type: 'object', additionalProperties: true },
          { type: 'array', items: {} },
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

function wrapJsonResponse(
  response: ResponseObject,
  statusCode: number,
  document: OpenAPIObject,
): void {
  if (isEventStream(response.content)) {
    return;
  }

  if (!response.content) {
    response.content = {
      'application/json': {
        schema: successEnvelope(statusCode),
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
    media.schema = successEnvelope(statusCode, media.schema);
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
  for (const pathItem of Object.values(document.paths)) {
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
          wrapJsonResponse(response, statusCode, document);
        } else if (status === 'default' || statusCode >= 400) {
          documentErrorResponse(response);
        }
      }
    }
  }
}
