import type {} from '@atcute/lexicons';
import * as v from '@atcute/lexicons/validations';
import type {} from '@atcute/lexicons/ambient';
import * as GardenProfileDefs from "./defs.ts";
import * as GardenProfileItemDecoration from "./item/decoration.ts";
import * as GardenProfileItemScreen from "./item/screen.ts";

const _fenceSchema = /*#__PURE__*/ v.object(
	{
		"$type": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.literal("garden.profile.plot#fence")),
		/**
		 * Paint colour of a picket fence. Ignored by styles that are not painted.
		 */
		get "color"() {
			return /*#__PURE__*/ v.optional(GardenProfileDefs.rgbSchema)
		},
		/**
		 * Unknown styles render as the default fence.
		 * @maxLength 64
		 */
		"style": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
			/*#__PURE__*/ v.string<"hedge" | "none" | "picket" | "wall" | (string & {})>(),
			[/*#__PURE__*/ v.stringLength(0, 64)]
		)),
	}
);
const _groundSchema = /*#__PURE__*/ v.object(
	{
		"$type": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.literal("garden.profile.plot#ground")),
		/**
		 * Unknown styles render as lawn.
		 * @maxLength 64
		 */
		"style": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
			/*#__PURE__*/ v.string<"gravel" | "lawn" | "meadow" | "paved" | "sand" | (string & {})>(),
			[/*#__PURE__*/ v.stringLength(0, 64)]
		)),
	}
);
const _mainSchema = /*#__PURE__*/ v.record(
	/*#__PURE__*/ v.literal("self"),
	/*#__PURE__*/ v.object(
		{
			"$type": /*#__PURE__*/ v.literal("garden.profile.plot"),
			"createdAt": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.datetimeString()),
			get "fence"() {
				return /*#__PURE__*/ v.optional(fenceSchema)
			},
			get "ground"() {
				return /*#__PURE__*/ v.optional(groundSchema)
			},
			/**
			 * Items placed on the plot. Clients skip items of unknown kinds and keep them unchanged when saving.
			 * @maxLength 50
			 */
			get "items"() {
				return /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
					/*#__PURE__*/ v.array(placementSchema),
					[/*#__PURE__*/ v.arrayLength(0, 50)]
				))
			},
			"updatedAt": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.datetimeString()),
		}
	)
);
const _placementSchema = /*#__PURE__*/ v.object(
	{
		"$type": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.literal("garden.profile.plot#placement")),
		get "item"() {
			return /*#__PURE__*/ v.variant([
				GardenProfileItemDecoration.mainSchema,
				GardenProfileItemScreen.mainSchema
			])
		},
		/**
		 * Degrees, clockwise as seen from above. 0 faces the street. Missing means 0.
		 * @minimum 0
		 * @maximum 359
		 */
		"rotation": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
			/*#__PURE__*/ v.integer(),
			[/*#__PURE__*/ v.integerRange(0, 359)]
		)),
		/**
		 * @minimum 0
		 * @maximum 1000
		 */
		"x": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
			/*#__PURE__*/ v.integer(),
			[/*#__PURE__*/ v.integerRange(0, 1000)]
		)),
		/**
		 * @minimum 0
		 * @maximum 1000
		 */
		"y": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
			/*#__PURE__*/ v.integer(),
			[/*#__PURE__*/ v.integerRange(0, 1000)]
		)),
	}
);
type fence$schematype = typeof _fenceSchema;
type ground$schematype = typeof _groundSchema;
type main$schematype = typeof _mainSchema;
type placement$schematype = typeof _placementSchema;

export interface fenceSchema extends fence$schematype {}

export interface groundSchema extends ground$schematype {}

export interface mainSchema extends main$schematype {}

export interface placementSchema extends placement$schematype {}
export const fenceSchema = _fenceSchema as fenceSchema;
export const groundSchema = _groundSchema as groundSchema;
export const mainSchema = _mainSchema as mainSchema;
export const placementSchema = _placementSchema as placementSchema;

export interface Fence extends v.InferInput<typeof fenceSchema> {}

export interface Ground extends v.InferInput<typeof groundSchema> {}

export interface Main extends v.InferInput<typeof mainSchema> {}

export interface Placement extends v.InferInput<typeof placementSchema> {}
declare module '@atcute/lexicons/ambient' {
	interface Records {
		"garden.profile.plot": mainSchema;
	}
}
