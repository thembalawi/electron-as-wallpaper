import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import {
	isLiteralTypeNode,
	isNamedTupleMember,
	isParameterDeclaration,
	isPropertyDeclaration,
	isPropertySignatureDeclaration,
	isStringLiteral,
	isTupleTypeNode,
	isTypeAliasDeclaration,
	isUnionTypeNode,
	isVariableDeclaration,
	type TypeNode,
} from "typescript/ast";
import {
	API,
	type Checker,
	formatDiagnostics,
	type Signature,
	SignatureKind,
	type Symbol,
	SymbolFlags,
	type Type,
	TypeFormatFlags,
} from "typescript/async";
import { type FileSystemCallbacks, serverFS } from "typescript/fs";

export interface FieldReference {
	name: string;
	type: string;
	optional: boolean;
	doc: string;
	default: string | null;
}

export interface ParameterReference {
	name: string;
	type: string;
	optional: boolean;
	doc: string;
}

export interface FunctionReference {
	name: string;
	signature: string;
	doc: string;
	params: ParameterReference[];
	returns: string;
}

export interface ConstantReference {
	name: string;
	type: string;
	doc: string;
}

export interface TypeReference {
	name: string;
	kind: "interface" | "type";
	doc: string;
	definition: string | null;
	values: string[] | null;
	fields: FieldReference[];
}

export interface EventReference {
	name: string;
	doc: string;
	payload: string;
	fields: FieldReference[];
}

export interface Requirement {
	name: string;
	minimum: string;
	declared: string;
	file: string;
}

export interface Sample {
	id: string;
	title: string;
	file: string;
	language: "ts";
	code: string;
}

export interface Api {
	functions: FunctionReference[];
	constants: ConstantReference[];
	types: TypeReference[];
	events: EventReference[];
}

export interface Reference extends Api {
	name: string;
	version: string;
	requirements: Requirement[];
	capabilities: FieldReference[];
	samples: Sample[];
}

const ROOT = join(import.meta.dir, "..");
const LIB = join(ROOT, "lib").replaceAll("\\", "/");
const EVENTS = "WallpaperEvents";
const CAPABILITIES = "Capabilities";

const COMMENT_PATTERN = /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;

// The compiler prints `{@link name}` as `name`, and the readers of reference.json need the mark: the files are
// handed to it with another one of the same length, put back in what it prints.
const LINK_MARK = "{@link ";
const HELD_LINK_MARK = "{#link ";

const LINKS_KEPT: FileSystemCallbacks = {
	directoryExists: serverFS.useOS,
	fileExists: serverFS.useOS,
	getAccessibleEntries: serverFS.useOS,
	readFile: (path) =>
		path.startsWith(`${LIB}/`)
			? readFileSync(path, "utf8").replaceAll(LINK_MARK, HELD_LINK_MARK)
			: serverFS.useOS,
	realpath: serverFS.useOS,
	stat: serverFS.useOS,
	writeFile: serverFS.useOS,
	removeFile: serverFS.useOS,
};

function writtenOf(text: string): string {
	return text.replaceAll(HELD_LINK_MARK, LINK_MARK).trim();
}

interface Opened {
	api: API;
	checker: Checker;
}

async function textOf(node: TypeNode, { api }: Opened): Promise<string> {
	const text = await api.printer.printNode(node);
	return text
		.replace(COMMENT_PATTERN, " ")
		.replace(/\s+/g, " ")
		.replace(/^ ?\| /, "")
		.trim();
}

function valuesOf(node: TypeNode): string[] | null {
	if (!isUnionTypeNode(node)) {
		return null;
	}
	const values = node.types.map((member) =>
		isLiteralTypeNode(member) && isStringLiteral(member.literal) ? member.literal.text : null,
	);
	return values.every((value) => value !== null) ? values : null;
}

async function docOf(symbol: Symbol, { checker }: Opened): Promise<string> {
	return writtenOf(await symbol.getDocumentationComment(checker));
}

async function tagOf(symbol: Symbol, { checker }: Opened, name: string): Promise<string | null> {
	const tags = await symbol.getJsDocTags(checker);
	const tag = tags.find((t) => t.name === name);
	return tag === undefined ? null : writtenOf(tag.text ?? "");
}

async function typeTextOf(symbol: Symbol, opened: Opened): Promise<string> {
	const { checker } = opened;
	const declaration = await symbol.valueDeclaration?.resolve();
	if (
		declaration !== undefined &&
		(isPropertySignatureDeclaration(declaration) ||
			isParameterDeclaration(declaration) ||
			isPropertyDeclaration(declaration) ||
			isVariableDeclaration(declaration)) &&
		declaration.type !== undefined
	) {
		return await textOf(declaration.type, opened);
	}
	return await checker.typeToString(
		await checker.getTypeOfSymbol(symbol),
		undefined,
		TypeFormatFlags.NoTruncation | TypeFormatFlags.UseAliasDefinedOutsideCurrentScope,
	);
}

async function fieldsOf(type: Type, opened: Opened): Promise<FieldReference[]> {
	const fields: FieldReference[] = [];
	for (const property of await opened.checker.getPropertiesOfType(type)) {
		fields.push({
			name: property.name,
			type: await typeTextOf(property, opened),
			optional: (property.flags & SymbolFlags.Optional) !== 0,
			doc: await docOf(property, opened),
			default: await tagOf(property, opened, "default"),
		});
	}
	return fields;
}

async function functionOf(
	name: string,
	symbol: Symbol,
	signature: Signature,
	opened: Opened,
): Promise<FunctionReference> {
	const { checker } = opened;
	const params: ParameterReference[] = [];
	for (const parameter of await signature.getParameters()) {
		const declaration = await parameter.valueDeclaration?.resolve();
		params.push({
			name: parameter.name,
			type: await typeTextOf(parameter, opened),
			optional:
				declaration !== undefined &&
				isParameterDeclaration(declaration) &&
				(await checker.isOptionalParameter(declaration)),
			doc: await docOf(parameter, opened),
		});
	}
	const returns = await checker.typeToString(
		await checker.getReturnTypeOfSignature(signature),
		undefined,
		TypeFormatFlags.NoTruncation,
	);
	return {
		name,
		signature: `${name}(${params.map((p) => `${p.name}${p.optional ? "?" : ""}: ${p.type}`).join(", ")}): ${returns}`,
		doc: await docOf(symbol, opened),
		params,
		returns,
	};
}

async function typeOf(symbol: Symbol, opened: Opened): Promise<TypeReference> {
	const declaration = await symbol.declarations[0]?.resolve();
	const doc = await docOf(symbol, opened);
	if (declaration !== undefined && isTypeAliasDeclaration(declaration)) {
		return {
			name: symbol.name,
			kind: "type",
			doc,
			definition: await textOf(declaration.type, opened),
			values: valuesOf(declaration.type),
			fields: [],
		};
	}
	return {
		name: symbol.name,
		kind: "interface",
		doc,
		definition: null,
		values: null,
		fields: await fieldsOf(await opened.checker.getDeclaredTypeOfSymbol(symbol), opened),
	};
}

async function eventsOf(symbol: Symbol, opened: Opened): Promise<EventReference[]> {
	const { checker } = opened;
	const events: EventReference[] = [];
	for (const property of await checker.getPropertiesOfType(
		await checker.getDeclaredTypeOfSymbol(symbol),
	)) {
		const declaration = await property.valueDeclaration?.resolve();
		const tuple =
			declaration !== undefined && isPropertySignatureDeclaration(declaration)
				? declaration.type
				: undefined;
		const first = tuple !== undefined && isTupleTypeNode(tuple) ? tuple.elements[0] : undefined;
		const payload = first !== undefined && isNamedTupleMember(first) ? first.type : first;
		if (payload === undefined) {
			throw new Error(`${EVENTS}.${property.name} is not a one-element tuple`);
		}
		events.push({
			name: property.name,
			doc: await docOf(property, opened),
			payload: await textOf(payload, opened),
			fields: await fieldsOf(await checker.getTypeFromTypeNode(payload), opened),
		});
	}
	return events;
}

export async function apiOf(entry: string): Promise<Api> {
	await using api = new API({ cwd: ROOT, fs: LINKS_KEPT });
	const config = join(ROOT, "tsconfig.json");
	const snapshot = await api.createSnapshot({ openProjects: [config] });
	const project = snapshot.getConfiguredProject(config);
	if (project === undefined) {
		throw new Error(`${config} did not open`);
	}
	const { checker, program } = project;
	const problems = [
		...(await program.getSyntacticDiagnostics(entry)),
		...(await program.getSemanticDiagnostics(entry)),
	];
	if (problems.length > 0) {
		throw new Error(formatDiagnostics(problems, program));
	}
	const source = await program.getSourceFile(entry);
	const moduleSymbol = source === undefined ? undefined : await checker.getSymbolAtLocation(source);
	if (moduleSymbol === undefined) {
		throw new Error(`${entry} is not a module`);
	}
	const opened: Opened = { api, checker };
	const reference: Api = { functions: [], constants: [], types: [], events: [] };
	for (const exported of await checker.getExportsOfModule(moduleSymbol)) {
		const symbol =
			exported.flags & SymbolFlags.Alias ? await checker.getAliasedSymbol(exported) : exported;
		const name = exported.name;
		if (name === "default") {
			continue;
		}
		if (symbol.flags & (SymbolFlags.Interface | SymbolFlags.TypeAlias)) {
			reference.types.push(await typeOf(symbol, opened));
			if (name === EVENTS) {
				reference.events = await eventsOf(symbol, opened);
			}
			continue;
		}
		const [signature] = await checker.getSignaturesOfType(
			await checker.getTypeOfSymbol(symbol),
			SignatureKind.Call,
		);
		if (symbol.flags & SymbolFlags.Function && signature !== undefined) {
			reference.functions.push(await functionOf(name, symbol, signature, opened));
		} else if (symbol.flags & SymbolFlags.Variable) {
			reference.constants.push({
				name,
				type: await typeTextOf(symbol, opened),
				doc: await docOf(symbol, opened),
			});
		}
	}
	return reference;
}

export function undocumented(api: Api): string[] {
	const missing = new Set<string>();
	const fields = (owner: string, list: readonly FieldReference[]) => {
		for (const field of list) {
			if (field.doc === "") {
				missing.add(`${owner}: field ${field.name} has no doc comment`);
			}
		}
	};
	for (const fn of api.functions) {
		if (fn.doc === "") {
			missing.add(`function ${fn.name} has no doc comment`);
		}
	}
	for (const constant of api.constants) {
		if (constant.doc === "") {
			missing.add(`constant ${constant.name} has no doc comment`);
		}
	}
	for (const type of api.types) {
		if (type.doc === "") {
			missing.add(`type ${type.name} has no doc comment`);
		}
		fields(`type ${type.name}`, type.fields);
	}
	for (const event of api.events) {
		if (event.doc === "") {
			missing.add(`event ${event.name} has no doc comment`);
		}
		fields(`event ${event.name}`, event.fields);
	}
	return [...missing];
}

export function minimumOf(range: string): string {
	const match = /\d+(?:\.\d+)*/.exec(range);
	if (match === null) {
		throw new Error(`no version in the range ${range}`);
	}
	return match[0];
}

export function samplesOf(dir: string): Sample[] {
	return readdirSync(dir)
		.filter((file) => file.endsWith(".ts"))
		.sort()
		.map((file) => {
			const [first = "", ...rest] = readFileSync(join(dir, file), "utf8")
				.replaceAll("\r\n", "\n")
				.split("\n");
			const title = /^\/\/ (\S.*)$/.exec(first)?.[1]?.trim();
			if (title === undefined) {
				throw new Error(`examples/docs/${file}: the first line must be a "// title" comment`);
			}
			while (rest[0] === "") {
				rest.shift();
			}
			return {
				id: file.replace(/\.ts$/, ""),
				title,
				file: `examples/docs/${file}`,
				language: "ts",
				code: rest.join("\n"),
			};
		});
}

export async function referenceOf(root: string = ROOT): Promise<Reference> {
	const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
		name: string;
		version: string;
		peerDependencies?: Record<string, string>;
	};
	const api = await apiOf(join(root, "lib", "main.ts"));
	const capabilities = api.types.find((type) => type.name === CAPABILITIES);
	if (capabilities === undefined) {
		throw new Error(`lib/main.ts does not export ${CAPABILITIES}`);
	}
	return {
		name: pkg.name,
		version: pkg.version,
		requirements: Object.entries(pkg.peerDependencies ?? {}).map(([name, declared]) => ({
			name,
			minimum: minimumOf(declared),
			declared,
			file: "package.json",
		})),
		...api,
		capabilities: capabilities.fields,
		samples: samplesOf(join(root, "examples", "docs")),
	};
}

if (import.meta.main) {
	const out =
		process.argv[2] !== undefined ? resolve(process.argv[2]) : join(ROOT, "dist", "reference.json");
	const reference = await referenceOf();
	const missing = undocumented(reference);
	if (missing.length > 0) {
		for (const line of missing) {
			process.stderr.write(`reference: ${line}\n`);
		}
		process.exit(1);
	}
	mkdirSync(dirname(out), { recursive: true });
	await Bun.write(out, `${JSON.stringify(reference, null, "\t")}\n`);
	console.log(`wrote ${out}`);
}
