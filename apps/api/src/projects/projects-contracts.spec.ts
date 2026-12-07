import {
  createProjectSchema,
  updateProjectSchema,
} from '@framelogic/contracts';
import { describe, expect, it } from 'vitest';

describe('Contratos de escritura de Proyectos', () => {
  const invalidText = [
    ['carácter nulo', 'A\u0000B'],
    ['suplente alto inicial', '\uD800A'],
    ['suplente bajo intermedio', 'A\uDC00B'],
    ['suplente alto final', 'A\uD83D\uDE80\uD800'],
    ['par válido seguido por un suplente bajo', 'A\uD83D\uDE80\uDC00'],
    ['dos suplentes altos seguidos', 'A\uD800\uD801B'],
  ] as const;

  it.each(invalidText)(
    'rechaza %s en ambos campos de POST y PATCH',
    (_case, value) => {
      for (const field of ['name', 'description'] as const) {
        const body = { name: 'Proyecto', [field]: value };
        for (const result of [
          createProjectSchema.safeParse(body),
          updateProjectSchema.safeParse({ ...body, id: 'project' }),
        ]) {
          expect(result.success).toBe(false);
          if (!result.success) {
            expect(result.error.issues).toEqual([
              expect.objectContaining({ path: [field] }),
            ]);
          }
        }
      }
    },
  );

  it('conserva acentos, ñ, formas combinadas y pares sustitutos válidos tras trim', () => {
    const text = 'Diseño, á, e\u0301, 🚀 y \uD800\uDC00';
    const body = { name: ' ' + text + ' ', description: '\t' + text + '\n' };
    expect(createProjectSchema.parse(body)).toEqual({
      name: text,
      description: text,
    });
    expect(updateProjectSchema.parse({ id: 'project', ...body })).toEqual({
      id: 'project',
      name: text,
      description: text,
    });
  });

  it('conserva los límites por puntos de código después de trim', () => {
    const name = '🚀'.repeat(120);
    const description = 'ñ'.repeat(500);
    const valid = {
      name: ' ' + name + ' ',
      description: ' ' + description + ' ',
    };
    expect(createProjectSchema.parse(valid)).toEqual({ name, description });
    expect(updateProjectSchema.parse({ id: 'project', ...valid })).toEqual({
      id: 'project',
      name,
      description,
    });
    for (const body of [
      { name: name + 'A' },
      { name: 'A', description: description + 'B' },
    ]) {
      expect(createProjectSchema.safeParse(body).success).toBe(false);
      expect(
        updateProjectSchema.safeParse({ id: 'project', ...body }).success,
      ).toBe(false);
    }
  });

  it('mantiene la omisión, la cadena vacía y la nulabilidad de descripción', () => {
    expect(createProjectSchema.parse({ name: 'A' })).toEqual({ name: 'A' });
    expect(createProjectSchema.parse({ name: 'A', description: ' ' })).toEqual({
      name: 'A',
      description: '',
    });
    expect(
      createProjectSchema.safeParse({ name: 'A', description: null }).success,
    ).toBe(false);
    expect(updateProjectSchema.parse({ id: 'p', name: 'A' })).toEqual({
      id: 'p',
      name: 'A',
    });
    expect(updateProjectSchema.parse({ id: 'p', description: null })).toEqual({
      id: 'p',
      description: null,
    });
    expect(updateProjectSchema.parse({ id: 'p', description: ' ' })).toEqual({
      id: 'p',
      description: '',
    });
  });
});
