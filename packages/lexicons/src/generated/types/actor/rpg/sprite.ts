import type {} from '@atcute/lexicons';
import * as v from '@atcute/lexicons/validations';
import type {} from '@atcute/lexicons/ambient';

const _mainSchema = /*#__PURE__*/ v.record(
	/*#__PURE__*/ v.literal("self"),
	/*#__PURE__*/ v.object(
		{
			"$type": /*#__PURE__*/ v.literal("actor.rpg.sprite"),
			/**
			 * Milliseconds per frame for animation playback. Defaults to 200 if omitted.
			 * @minimum 50
			 * @maximum 2000
			 */
			"animationSpeed": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.integer(),
				[/*#__PURE__*/ v.integerRange(50, 2000)]
			)),
			/**
			 * Number of columns per animation cycle
			 * @minimum 1
			 * @maximum 16
			 */
			"columns": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.integer(),
				[/*#__PURE__*/ v.integerRange(1, 16)]
			)),
			/**
			 * When this record was first created
			 */
			"createdAt": /*#__PURE__*/ v.datetimeString(),
			/**
			 * Height of a single frame in pixels (if not auto-calculated from height/rows)
			 * @minimum 1
			 * @maximum 512
			 */
			"frameHeight": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.integer(),
				[/*#__PURE__*/ v.integerRange(1, 512)]
			)),
			/**
			 * Width of a single frame in pixels (if not auto-calculated from width/columns)
			 * @minimum 1
			 * @maximum 512
			 */
			"frameWidth": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.integer(),
				[/*#__PURE__*/ v.integerRange(1, 512)]
			)),
			/**
			 * Total number of animation frames
			 * @minimum 1
			 * @maximum 64
			 */
			"frames": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.integer(),
				[/*#__PURE__*/ v.integerRange(1, 64)]
			)),
			/**
			 * Total height of the sprite sheet in pixels
			 * @minimum 1
			 * @maximum 4096
			 */
			"height": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.integer(),
				[/*#__PURE__*/ v.integerRange(1, 4096)]
			)),
			/**
			 * True when this sprite was directly uploaded or drawn by the user (not composed or recomposed by the actor.rpg.generator pipeline). When set, tools such as the theatre will not recompose this sprite from generator layers.
			 */
			"isCustom": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.boolean()),
			/**
			 * The Minecraft username or UUID this sprite was generated from. Only set when origin is 'minecraft'.
			 * @maxLength 64
			 * @maxGraphemes 64
			 */
			"minecraftName": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.string(),
				[
					/*#__PURE__*/ v.stringLength(0, 64),
					/*#__PURE__*/ v.stringGraphemes(0, 64)
				]
			)),
			/**
			 * Display name for the character (optional, can differ from Bluesky display name)
			 * @maxLength 100
			 * @maxGraphemes 50
			 */
			"name": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.string(),
				[
					/*#__PURE__*/ v.stringLength(0, 100),
					/*#__PURE__*/ v.stringGraphemes(0, 50)
				]
			)),
			/**
			 * Optional tag indicating how this sprite was generated. Known values: 'minecraft' (converted from a Minecraft skin via the rpg.actor Minecraft Spriter).
			 * @maxLength 32
			 * @maxGraphemes 32
			 */
			"origin": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.string(),
				[
					/*#__PURE__*/ v.stringLength(0, 32),
					/*#__PURE__*/ v.stringGraphemes(0, 32)
				]
			)),
			/**
			 * Number of rows in the sprite sheet (typically 4 for directional sprites: down, left, right, up)
			 * @minimum 1
			 * @maximum 16
			 */
			"rows": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.integer(),
				[/*#__PURE__*/ v.integerRange(1, 16)]
			)),
			/**
			 * AT-URI of the generator record this sprite was composed from, if any (e.g. at://did:plc:xxx/actor.rpg.generator/self)
			 */
			"source": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.resourceUriString()),
			/**
			 * The sprite sheet image (PNG only). Max 10MB.
			 * @accept image/png
			 * @maxSize 10000000
			 */
			"spriteSheet": /*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.blob(),
				[
					/*#__PURE__*/ v.blobSize(10000000),
					/*#__PURE__*/ v.blobAccept(["image/png"])
				]
			),
			/**
			 * When this record was last modified
			 */
			"updatedAt": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.datetimeString()),
			/**
			 * Total width of the sprite sheet in pixels
			 * @minimum 1
			 * @maximum 4096
			 */
			"width": /*#__PURE__*/ v.optional(/*#__PURE__*/ v.constrain(
				/*#__PURE__*/ v.integer(),
				[/*#__PURE__*/ v.integerRange(1, 4096)]
			)),
		}
	)
);
type main$schematype = typeof _mainSchema;

export interface mainSchema extends main$schematype {}
export const mainSchema = _mainSchema as mainSchema;

export interface Main extends v.InferInput<typeof mainSchema> {}
declare module '@atcute/lexicons/ambient' {
	interface Records {
		"actor.rpg.sprite": mainSchema;
	}
}
