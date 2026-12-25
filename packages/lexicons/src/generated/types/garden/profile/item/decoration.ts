import type {} from '@atcute/lexicons';
import * as v from '@atcute/lexicons/validations';

const _mainSchema = /*#__PURE__*/ v.object(
	{
		"$type": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.literal("garden.profile.item.decoration")),
		/**
		 * @maxLength 64
		 */
		"kind": /*#__PURE__*/ v.constrain(
			/*#__PURE__*/ v.string<"bean-bed" | "bench" | "birdbath" | "boulder" | "broadleaf" | "bush" | "cabbage-bed" | "conifer" | "flower-bed" | "flowers" | "fountain" | "fruit-tree" | "lamp" | "lettuce-bed" | "rock" | "shed" | "table" | "table-parasol" | (string & {})>(),
			[/*#__PURE__*/ v.stringLength(0, 64)]
		),
	}
);
type main$schematype = typeof _mainSchema;

export interface mainSchema extends main$schematype {}
export const mainSchema = _mainSchema as mainSchema;

export interface Main extends v.InferInput<typeof mainSchema> {}
