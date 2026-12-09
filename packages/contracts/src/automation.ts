import { z } from "zod";
const id = z.string().min(1).max(200);
const vec = z.object({ x: z.number().finite(), y: z.number().finite(), z: z.number().finite() }).strict();
const space = z.enum(["local", "world"]);
export const changeSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("move_piece"), id, space, position: vec.optional(), displacement: vec.optional() }).strict(),
  z.object({ operation: z.literal("copy_piece"), id, space, direction: vec, distance: z.number().positive().finite(), count: z.literal(1) }).strict(),
  z.object({ operation: z.literal("copy_piece_array"), id, space, direction: vec, distance: z.number().positive().finite(), count: z.number().int().min(1).max(100) }).strict(),
]);
export const assemblyChangeSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("move_assembly"), id, space: z.literal("world"), displacement: vec }).strict(),
  z.object({ operation: z.literal("copy_assembly"), id, space: z.literal("world"), displacement: vec, count: z.literal(1) }).strict(),
  z.object({ operation: z.literal("copy_assembly_array"), id, space: z.literal("world"), displacement: vec, count: z.number().int().min(1).max(20) }).strict(),
]);

export const toolSchemas = {
  get_model_info: z.object({}).strict(),
  list_pieces: z.object({}).strict(),
  get_piece: z.object({ id }).strict(),
  list_piece_snaps: z.object({ id }).strict(),
  get_piece_axes: z.object({ id }).strict(),
  /** Read-only inspection of persisted instances and detailed-asset bounds. */
  query_objects: z.object({
    ids: z.array(id).max(100).optional(),
    search: z.string().max(200).optional(),
    selectedOnly: z.boolean().optional(),
    limit: z.number().int().min(1).max(100).optional(),
  }).strict(),
  describe_object: z.object({ id }).strict(),
  /** The hierarchy is distinct from piece selection, even when all members are selected. */
  list_assemblies: z.object({ limit: z.number().int().min(1).max(100).optional() }).strict(),
  get_selection_context: z.object({}).strict(),
  select_assembly: z.object({ id }).strict(),
  /** Exact same preview/confirmation engine for browser chat and remote MCP. */
  prepare_assembly_operation: z.object({ request: assemblyChangeSchema }).strict(),
  confirm_assembly_operation: z.object({ proposalId: id }).strict(),
  select_pieces: z.object({ ids: z.array(id).max(1000) }).strict(),
  prepare_operation: z.object({ request: changeSchema }).strict(),
  confirm_operation: z.object({ proposalId: id }).strict(),
  /** Create exact CAD geometry only after browser confirmation. World XYZ, mm. */
  prepare_line: z.object({ start: vec, end: vec }).strict(),
  confirm_line: z.object({ proposalId: id }).strict(),
  /** Native CAD circle in world XYZ, mm; XY is the explicit default plane. */
  prepare_circle: z.object({ center: vec, radius: z.number().positive().finite(), plane: z.enum(["XY", "XZ", "YZ"]).optional() }).strict(),
  confirm_circle: z.object({ proposalId: id }).strict(),
  /** Preview only: no commands are executed until confirm_commands approval. */
  prepare_commands: z.object({ commands: z.array(changeSchema).min(1).max(12) }).strict(),
  confirm_commands: z.object({ proposalId: id }).strict(),
  undo: z.object({}).strict(),
  redo: z.object({}).strict(),
};
export type ToolName = keyof typeof toolSchemas;
export const resultSchema = z.object({ ok: z.boolean(), data: z.record(z.string(), z.unknown()).optional(), error: z.string().optional() }).strict();
export type OperationResult = z.infer<typeof resultSchema>;
export const messageSchema = z.object({ id, tool: z.enum(Object.keys(toolSchemas) as [ToolName, ...ToolName[]]), args: z.unknown(), expiresAt: z.number().finite().optional() }).strict();
