import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type FieldReference, type Reference, referenceOf, type Sample, type TypeReference } from "./reference";
import { SUPPORT } from "./support";

const ROOT = join(import.meta.dir, "..");
const EVENTS = "WallpaperEvents";

export function skillDir(name: string): string {
	return `skills/${name}`;
}

function linked(text: string): string {
	return text.replace(/\{@link\s+([^}\s]+)\s*\}/g, "`$1`");
}

function flat(text: string): string {
	return linked(text)
		.replace(/\s*\n\s*/g, " ")
		.trim();
}

function cell(text: string): string {
	return flat(text).replaceAll("|", "\\|");
}

export function slug(heading: string): string {
	return heading
		.toLowerCase()
		.replace(/[^\p{L}\p{N} _-]/gu, "")
		.replaceAll(" ", "-");
}

export function firstSentence(text: string): string {
	const paragraph = flat(text.split(/\n\s*\n/)[0] ?? "");
	return /^(.*?[.!?])(?=\s|$)/.exec(paragraph)?.[1] ?? paragraph;
}

function sample(reference: Reference, id: string): Sample {
	const found = reference.samples.find((s) => s.id === id);
	if (found === undefined) {
		throw new Error(`examples/docs has no sample ${id}`);
	}
	return found;
}

function fence(language: string, code: string): string {
	return `\`\`\`${language}\n${code.trimEnd()}\n\`\`\``;
}

function fieldTable(fields: readonly FieldReference[], withDefault: boolean): string {
	const head = withDefault
		? "| Field | Type | Default | Description |\n| --- | --- | --- | --- |"
		: "| Field | Type | Description |\n| --- | --- | --- |";
	const rows = fields.map((field) => {
		const name = `\`${field.name}${field.optional ? "?" : ""}\``;
		const type = `\`${cell(field.type)}\``;
		const fallback = field.default === null ? "" : `\`${cell(field.default)}\``;
		return withDefault
			? `| ${name} | ${type} | ${fallback} | ${cell(field.doc)} |`
			: `| ${name} | ${type} | ${cell(field.doc)} |`;
	});
	return [
		head,
		...rows,
	].join("\n");
}

function typeSection(type: TypeReference): string {
	const body =
		type.kind === "type"
			? fence("ts", `type ${type.name} = ${type.definition ?? ""};`)
			: fieldTable(
					type.fields,
					type.fields.some((field) => field.default !== null),
				);
	return `### \`${type.name}\`\n\n${linked(type.doc)}\n\n${body}`;
}

function frontmatter(reference: Reference): string {
	const description = [
		`Writes correct Electron code with ${reference.name}, the library that puts a BrowserWindow behind the desktop icons as a live wallpaper.`,
		"Use when an Electron app should become a desktop wallpaper or live wallpaper, sit behind the icons on one monitor or all of them,",
		"take mouse and keyboard input on the desktop, pause while hidden, hide the desktop icons, or recover when the desktop restarts.",
	].join(" ");
	return [
		"---",
		`name: ${reference.name}`,
		`description: ${description}`,
		"license: MIT",
		"---",
	].join("\n");
}

function requirementText(reference: Reference): string {
	return reference.requirements
		.map(
			(requirement) =>
				`${requirement.name === "electron" ? "Electron" : requirement.name} ${requirement.minimum.replace(/\.0$/, "").replace(/\.0$/, "")} or newer`,
		)
		.join(", ");
}

function skillMarkdown(reference: Reference): string {
	const first = sample(reference, "first-wallpaper");
	const functions = reference.functions
		.map(
			(fn) =>
				`| \`${fn.name}(${fn.params.map((p) => `${p.name}${p.optional ? "?" : ""}`).join(", ")})\` | ${cell(firstSentence(fn.doc))} |`,
		)
		.join("\n");
	const events = reference.events
		.map(
			(event) =>
				`| \`${event.name}\` | ${event.fields.map((f) => `\`${f.name}\``).join(", ")} | ${cell(firstSentence(event.doc))} |`,
		)
		.join("\n");
	const recipes = reference.samples
		.map((s) => `\`${s.id}\` (${s.title.replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase())})`)
		.join(", ");
	return `${frontmatter(reference)}

# ${reference.name}

Puts an Electron \`BrowserWindow\` behind the desktop icons as the desktop wallpaper, on one monitor or all of them, with mouse and keyboard input, visibility events and recovery. This skill describes version ${reference.version}; it needs ${requirementText(reference)}.

${SUPPORT}

## Install

${fence("bash", `bun add ${reference.name}`)}

npm, pnpm and yarn work the same way. The native addon ships prebuilt in an optional dependency, so installing needs no Rust and no \`electron-rebuild\`; never install with optional dependencies turned off. When the app is packaged into an asar archive, keep \`.node\` files unpacked.

## Minimal setup

${first.title}

${fence(first.language, first.code)}

## Rules

1. **Main process only.** Import and call the library in Electron's main process: it takes a \`BrowserWindow\`. A renderer or preload script cannot load it, so when the page must start or stop the wallpaper, send an IPC message and call the library in the main process. Never call it from a worker thread.
2. **Window shape and order.** After \`app.whenReady()\`, create the window with \`show: false\`, \`frame: false\` and \`skipTaskbar: true\`, call \`attach\`, then show it with \`showInactive()\` once it is \`ready-to-show\`, as in the setup above.
3. **Check, then attach.** \`capabilities()\` needs no window: when \`supported\` is false, hide the wallpaper feature instead of calling \`attach\`. \`attach\` throws with the reason when it cannot (a destroyed or minimised window, a desktop it cannot use), so wrap it in \`try\`/\`catch\`. An error that names a Chromium switch means Electron must be started with that switch; the library never sets switches itself.
4. **Pending attaches.** A result with \`pending: true\` means the desktop was not ready: an \`attached\` or \`attach-failed\` event follows. Listen to both before relying on the window being in place.
5. **Lost windows.** Every app listens to \`lost\`: the desktop destroyed the window (its shell restarted or it rebuilt its layer). Check \`isDestroyed()\` on the old window, create a new \`BrowserWindow\` and \`attach\` it again (the \`recreate-after-lost\` recipe). \`reattached\` needs no action: the library already put the window back.
6. **Closing.** Closing an attached window needs no \`detach\`, and quitting needs no \`reset\`: the desktop is repainted once the window is gone. Never put \`detach\` in a \`close\` handler, because it also detaches a window whose close the app then cancels (hide to tray). Call \`detach\` only to turn a wallpaper back into a normal window that stays open.
7. **Placement and units.** \`placement\` is \`"keep"\` (the default), \`"span"\` (every monitor), \`{ monitor }\` (an index into \`monitors()\`, a \`MonitorInfo.device\` name, or \`"primary"\`) or a rect. Take monitor indexes and names from \`monitors()\`, never from \`screen.getAllDisplays()\`. Every rect the library takes or reports is in physical pixels, not DIPs: convert Electron rects with \`screen.dipToScreenRect(null, rect)\`. Move an attached window with \`setPlacement\`.
8. **Input.** A wallpaper gets no input unless \`forwardMouseInput\` or \`forwardKeyboardInput\` is set in \`attach\`, or turned on later with \`setInput\`. The page then receives ordinary DOM events without taking focus: never forward input by hand. Keys arrive only after a click on the wallpaper; \`capabilities().keyboard\` is \`needsPermission\` until the user grants a system permission.
9. **Pause while hidden.** Stop animating when \`visibility()\` or a \`visibility\` event reports \`visible: false\` for a monitor whose \`windows\` hold the wallpaper, and resume on \`visible: true\` (the \`pause-when-hidden\` recipe). Only \`fullscreen\`, \`covered\`, \`locked\` and \`displayOff\` hide it; \`onBattery\`, \`batterySaver\` and \`remoteSession\` are reported while it stays visible.
10. **GPU, transparency and icons.** Never call \`app.disableHardwareAcceleration()\` in a wallpaper app: where \`capabilities().mode\` is \`raised\`, a wallpaper painted without the GPU stays blank. For a see-through wallpaper, create the window with \`transparent: true\` and pass \`transparent: true\` to \`attach\`. \`setDesktopIconsVisible\` changes the user's desktop: keep what \`desktopIconsVisible()\` returned and restore it on quit.

\`pin\` and \`unpin\` are for normal windows (on top, kept through Show Desktop), not wallpapers.

## Functions

| Function | What it does |
| --- | --- |
${functions}

## Events

Listen on the \`wallpaper\` emitter in the main process: \`wallpaper.on("lost", ({ window, cause }) => {})\`.

| Event | Payload | When |
| --- | --- | --- |
${events}

## References

- [references/api.md](references/api.md): read for exact signatures and every option, result, state and value type (\`AttachOptions\`, \`Placement\`, \`Capabilities\`, \`DesktopMode\`, \`HiddenReason\`).
- [references/events.md](references/events.md): read before writing a \`wallpaper.on\` listener, for each event's payload fields.
- [references/recipes.md](references/recipes.md): read for a complete, type-checked sample: ${recipes}.
`;
}

function apiMarkdown(reference: Reference): string {
	const types = reference.types.filter((type) => type.name !== EVENTS);
	const functions = reference.functions
		.map((fn) => {
			const params = fn.params
				.filter((param) => param.doc !== "")
				.map((param) => `- \`${param.name}\`: ${flat(param.doc)}`);
			return [
				`### \`${fn.name}\``,
				fence("ts", fn.signature),
				linked(fn.doc),
				...(params.length > 0
					? [
							params.join("\n"),
						]
					: []),
			].join("\n\n");
		})
		.join("\n\n");
	const constants = reference.constants
		.map(
			(constant) =>
				`### \`${constant.name}\`\n\n${fence("ts", `const ${constant.name}: ${constant.type}`)}\n\n${linked(constant.doc)}`,
		)
		.join("\n\n");
	const contents = [
		"## Contents",
		"",
		`- [Functions](#functions): ${reference.functions.map((fn) => `\`${fn.name}\``).join(", ")}`,
		`- [Constants](#constants): ${reference.constants.map((constant) => `\`${constant.name}\``).join(", ")}`,
		`- [Types](#types): ${types.map((type) => `\`${type.name}\``).join(", ")}`,
	].join("\n");
	return `# ${reference.name} ${reference.version} API

Everything is exported from \`${reference.name}\` and runs in Electron's main process. Event payloads are in [events.md](events.md).

${contents}

## Functions

${functions}

## Constants

${constants}

## Types

${types.map(typeSection).join("\n\n")}
`;
}

function eventsMarkdown(reference: Reference): string {
	const emitter = reference.constants.find((constant) => constant.name === "wallpaper");
	const events = reference.events
		.map(
			(event) =>
				`## \`${event.name}\`\n\n${linked(event.doc)}\n\nPayload: \`${flat(event.payload)}\`\n\n${fieldTable(event.fields, false)}`,
		)
		.join("\n\n");
	return `# ${reference.name} ${reference.version} events

${emitter === undefined ? "" : `${linked(emitter.doc)}\n\n`}Contents: ${reference.events.map((event) => `[\`${event.name}\`](#${slug(event.name)})`).join(", ")}.

${events}
`;
}

function recipesMarkdown(reference: Reference): string {
	const recipes = reference.samples.map((s) => `## ${s.id}\n\n${s.title}\n\n${fence(s.language, s.code)}`).join("\n\n");
	return `# ${reference.name} ${reference.version} recipes

Complete samples, each compiled against the library. Call everything from Electron's main process.

Contents: ${reference.samples.map((s) => `[${s.id}](#${slug(s.id)})`).join(", ")}.

${recipes}
`;
}

export function skillOf(reference: Reference): Map<string, string> {
	return new Map([
		[
			"SKILL.md",
			skillMarkdown(reference),
		],
		[
			"references/api.md",
			apiMarkdown(reference),
		],
		[
			"references/events.md",
			eventsMarkdown(reference),
		],
		[
			"references/recipes.md",
			recipesMarkdown(reference),
		],
	]);
}

if (import.meta.main) {
	const reference = referenceOf();
	const dir = join(ROOT, skillDir(reference.name));
	rmSync(dir, {
		recursive: true,
		force: true,
	});
	for (const [file, text] of skillOf(reference)) {
		const path = join(dir, file);
		mkdirSync(dirname(path), {
			recursive: true,
		});
		writeFileSync(path, text);
	}
	console.log(`wrote ${skillDir(reference.name)}/`);
}
