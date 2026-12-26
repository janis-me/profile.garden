import type {} from '@atcute/lexicons';
import * as v from '@atcute/lexicons/validations';

const _mainSchema = /*#__PURE__*/ v.object(
	{
		"$type": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.literal("garden.profile.item.screen")),
		/**
		 * The app whose public things are shown. A screen with an unknown or missing source stands there with a neutral picture.
		 * @maxLength 64
		 */
		"source": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
			/*#__PURE__*/ v.string<"bluesky" | "streamplace" | "tangled" | (string & {})>(),
			[/*#__PURE__*/ v.stringLength(0, 64)]
		)),
	}
);
type main$schematype = typeof _mainSchema;

export interface mainSchema extends main$schematype {}
export const mainSchema = _mainSchema as mainSchema;

export interface Main extends v.InferInput<typeof mainSchema> {}
