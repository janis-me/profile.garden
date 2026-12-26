import type {} from '@atcute/lexicons';
import * as v from '@atcute/lexicons/validations';
import type {} from '@atcute/lexicons/ambient';

const _anchorSchema = /*#__PURE__*/ v.object(
	{
		"$type": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.literal("garden.profile.marker#anchor")),
		"did": /*#__PURE__*/ v.didString(),
		/**
		 * Metres to the east.
		 */
		"dx": /*#__PURE__*/ v.integer(),
		/**
		 * Metres to the south.
		 */
		"dz": /*#__PURE__*/ v.integer(),
	}
);
const _mainSchema = /*#__PURE__*/ v.record(
	/*#__PURE__*/ v.tidString(),
	/*#__PURE__*/ v.object(
		{
			"$type": /*#__PURE__*/ v.literal("garden.profile.marker"),
			/**
			 * Unknown colours show as yellow.
			 * @maxLength 64
			 */
			"color": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.string<"blue" | "green" | "red" | "white" | "yellow" | (string & {})>(),
				[/*#__PURE__*/ v.stringLength(0, 64)]
			)),
			"createdAt": /*#__PURE__*/ v.datetimeString(),
			/**
			 * Unknown icons show as a pin.
			 * @maxLength 64
			 */
			"icon": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.string<"flower" | "heart" | "house" | "leaf" | "pin" | "star" | (string & {})>(),
				[/*#__PURE__*/ v.stringLength(0, 64)]
			)),
			/**
			 * @maxLength 500
			 * @maxGraphemes 50
			 */
			"name": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.string(),
				[
					/*#__PURE__*/ v.stringLength(0, 500),
					/*#__PURE__*/ v.stringGraphemes(0, 50)
				]
			)),
			/**
			 * Where the marker is. Clients list markers with an unknown kind of place, and do not guess where they are.
			 */
			get "place"() {
				return /*#__PURE__*/ v.variant([plotSchema, pointSchema])
			},
			"updatedAt": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.datetimeString()),
		}
	)
);
const _plotSchema = /*#__PURE__*/ v.object({
	"$type": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.literal("garden.profile.marker#plot")),
	"did": /*#__PURE__*/ v.didString(),
});
const _pointSchema = /*#__PURE__*/ v.object(
	{
		"$type": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.literal("garden.profile.marker#point")),
		/**
		 * The gardens nearest to the point.
		 * @maxLength 16
		 */
		get "anchors"() {
			return /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.array(anchorSchema),
				[/*#__PURE__*/ v.arrayLength(0, 16)]
			))
		},
		/**
		 * The snapshotVersion of the map the coordinates belong to.
		 * @maxLength 64
		 */
		"map": /*#__PURE__*/ v.constrain(
			/*#__PURE__*/ v.string(),
			[/*#__PURE__*/ v.stringLength(0, 64)]
		),
		/**
		 * Metres to the east of the origin of that map.
		 */
		"x": /*#__PURE__*/ v.integer(),
		/**
		 * Metres to the south of the origin of that map.
		 */
		"z": /*#__PURE__*/ v.integer(),
	}
);
type anchor$schematype = typeof _anchorSchema;
type main$schematype = typeof _mainSchema;
type plot$schematype = typeof _plotSchema;
type point$schematype = typeof _pointSchema;

export interface anchorSchema extends anchor$schematype {}

export interface mainSchema extends main$schematype {}

export interface plotSchema extends plot$schematype {}

export interface pointSchema extends point$schematype {}
export const anchorSchema = _anchorSchema as anchorSchema;
export const mainSchema = _mainSchema as mainSchema;
export const plotSchema = _plotSchema as plotSchema;
export const pointSchema = _pointSchema as pointSchema;

export interface Anchor extends v.InferInput<typeof anchorSchema> {}

export interface Main extends v.InferInput<typeof mainSchema> {}

export interface Plot extends v.InferInput<typeof plotSchema> {}

export interface Point extends v.InferInput<typeof pointSchema> {}
declare module '@atcute/lexicons/ambient' {
	interface Records {
		"garden.profile.marker": mainSchema;
	}
}
