import type { OpenAPIObject } from '@nestjs/swagger';
import { addResponseSchemas } from './swagger-response';

function getResponse(
  document: OpenAPIObject,
  path: string,
  method: 'get' | 'post',
  status: string,
) {
  const response = document.paths[path]?.[method]?.responses[status];
  if (!response || '$ref' in response) {
    throw new Error(
      `Missing response ${method.toUpperCase()} ${path} ${status}`,
    );
  }
  return response;
}

describe('addResponseSchemas', () => {
  it('documents success and error envelopes, retaining response data schemas', () => {
    const document: OpenAPIObject = {
      openapi: '3.0.0',
      info: { title: 'Test API', version: '1.0' },
      paths: {
        '/items': {
          get: {
            responses: {
              '200': { description: 'Items returned.' },
              '404': { description: 'Item not found.' },
            },
          },
          post: {
            responses: {
              '201': {
                description: 'Item created.',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/CreatedItem' },
                  },
                },
              },
            },
          },
        },
        '/events': {
          post: {
            responses: {
              '200': {
                description: 'SSE stream.',
                content: {
                  'text/event-stream': { schema: { type: 'string' } },
                },
              },
            },
          },
        },
        '/ai': {
          post: {
            responses: {
              '200': {
                description: 'Custom AI envelope.',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/AiResponse' },
                  },
                },
              },
            },
          },
        },
      },
      components: {
        schemas: {
          CreatedItem: {
            type: 'object',
            properties: { id: { type: 'string' } },
          },
          AiResponse: {
            type: 'object',
            properties: {
              success: { type: 'boolean' },
              data: { type: 'object' },
            },
          },
        },
      },
    };

    addResponseSchemas(document);

    expect(
      getResponse(document, '/items', 'get', '200').content?.[
        'application/json'
      ]?.schema,
    ).toMatchObject({
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        statusCode: { type: 'integer', example: 200 },
        data: {},
      },
    });

    expect(
      getResponse(document, '/items', 'get', '404').content?.[
        'application/json'
      ]?.schema,
    ).toMatchObject({
      properties: {
        success: { enum: [false] },
        path: { type: 'string' },
        timestamp: { format: 'date-time' },
      },
    });

    expect(
      getResponse(document, '/items', 'post', '200').content?.[
        'application/json'
      ]?.schema,
    ).toMatchObject({
      properties: {
        data: { $ref: '#/components/schemas/CreatedItem' },
      },
    });

    expect(
      getResponse(document, '/events', 'post', '200').content?.[
        'text/event-stream'
      ]?.schema,
    ).toEqual({ type: 'string' });

    expect(
      getResponse(document, '/ai', 'post', '200').content?.['application/json']
        ?.schema,
    ).toEqual({ $ref: '#/components/schemas/AiResponse' });
  });

  it('documents concrete payload fields for core endpoints without manual decorators', () => {
    const document: OpenAPIObject = {
      openapi: '3.0.0',
      info: { title: 'Test API', version: '1.0' },
      paths: {
        '/nutrition/daily': {
          get: { responses: { '200': { description: 'Daily nutrition.' } } },
        },
        '/workouts': {
          get: { responses: { '200': { description: 'Workouts.' } } },
        },
        '/nutrition/suggest': {
          get: {
            responses: {
              '200': {
                description: 'Suggestions.',
                content: {
                  'application/json': {
                    schema: {
                      type: 'array',
                      items: { type: 'object', additionalProperties: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
      components: { schemas: {} },
    };

    addResponseSchemas(document);

    const daily = getResponse(document, '/nutrition/daily', 'get', '200');
    const dailySchema = daily.content?.['application/json']?.schema as {
      properties?: { data?: { properties?: Record<string, unknown> } };
    };
    expect(dailySchema.properties?.data?.properties).toEqual(
      expect.objectContaining({
        date: expect.any(Object),
        total_kcal: expect.any(Object),
        diary: expect.any(Object),
      }),
    );

    const workouts = getResponse(document, '/workouts', 'get', '200');
    const workoutSchema = workouts.content?.['application/json']?.schema as {
      properties?: { data?: { type?: string; items?: unknown } };
    };
    expect(workoutSchema.properties?.data).toEqual(
      expect.objectContaining({ type: 'array', items: expect.any(Object) }),
    );

    const suggestions = getResponse(document, '/nutrition/suggest', 'get', '200');
    const suggestionSchema = suggestions.content?.['application/json']?.schema as {
      properties?: { data?: { type?: string; items?: { properties?: Record<string, unknown> } } };
    };
    expect(suggestionSchema.properties?.data?.items?.properties).toEqual(
      expect.objectContaining({
        food: expect.any(Object),
        score: expect.any(Object),
      }),
    );
  });
});
