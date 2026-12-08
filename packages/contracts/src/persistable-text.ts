import type { z } from 'zod';

// Con la bandera u, un par válido se evalúa como un solo punto de código.
const unpersistableCodePoint = /[\u0000\uD800-\uDFFF]/u;

export function persistableText(schema: z.ZodString) {
    return schema.refine((value) => !unpersistableCodePoint.test(value), {
        message: 'El texto contiene caracteres que no pueden almacenarse.',
    });
}
