import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import ts from "typescript";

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
const EVENTS = "WallpaperEvents";
const CAPABILITIES = "Capabilities";

const printer = ts.createPrinter({ removeComments: true });

function textOf(node: ts.TypeNode): string {
	return printer
		.printNode(ts.EmitHint.Unspecified, node, node.getSourceFile())
		.replace(/\s+/g, " ")
		.replace(/^\| /, "")
		.trim();
}

function valuesOf(node: ts.TypeNode): string[] | null {
	if (!ts.isUnionTypeNode(node)) {
		return null;
	}
	const values = node.types.map((member) =>
		ts.isLiteralTypeNode(member) && ts.isStringLiteral(member.literal) ? member.literal.text : null,
	);
	return values.every((value) => value !== null) ? values : null;
}

function docOf(symbol: ts.Symbol, checker: ts.TypeChecker): string {
	return ts.displayPartsToString(symbol.getDocumentationComment(checker)).trim();
}

function tagOf(symbol: ts.Symbol, checker: ts.TypeChecker, name: string): string | null {
	const tag = symbol.getJsDocTags(checker).find((t) => t.name === name);
	return tag === undefined ? null : ts.displayPartsToString(tag.text).trim();
}

function typeTextOf(symbol: ts.Symbol, checker: ts.TypeChecker): string {
	const declaration = symbol.valueDeclaration;
	if (
		declaration !== undefined &&
		(ts.isPropertySignature(declaration) ||
			ts.isParameter(declaration) ||
			ts.isPropertyDeclaration(declaration) ||
			ts.isVariableDeclaration(declaration)) &&
		declaration.type !== undefined
	) {
		return textOf(declaration.type);
	}
	return checker.typeToString(
		checker.getTypeOfSymbol(symbol),
		undefined,
		ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope,
	);
}

function fieldsOf(type: ts.Type, checker: ts.TypeChecker): FieldReference[] {
	return checker
		.getPropertiesOfType(type)
		.map((property) => ({
			name: property.name,
			type: typeTextOf(property, checker),
			optional: (property.flags & ts.SymbolFlags.Optional) !== 0,
			doc: docOf(property, checker),
			default: tagOf(property, checker, "default"),
		}));
}

function functionOf(
	name: string,
	symbol: ts.Symbol,
	signature: ts.Signature,
	checker: ts.TypeChecker,
) {
	const params = signature.parameters.map((parameter) => {
		const declaration = parameter.valueDeclaration;
		return {
			name: parameter.name,
			type: typeTextOf(parameter, checker),
			optional:
				declaration !== undefined &&
				ts.isParameter(declaration) &&
				checker.isOptionalParameter(declaration),
			doc: docOf(parameter, checker),
		};
	});
	const returns = checker.typeToString(
		signature.getReturnType(),
		undefined,
		ts.TypeFormatFlags.NoTruncation,
	);
	return {
		name,
		signature: `${name}(${params.map((p) => `${p.name}${p.optional ? "?" : ""}: ${p.type}`).join(", ")}): ${returns}`,
		doc: docOf(symbol, checker),
		params,
		returns,
	};
}

function typeOf(symbol: ts.Symbol, checker: ts.TypeChecker): TypeReference {
	const declaration = symbol.declarations?.[0];
	if (declaration !== undefined && ts.isTypeAliasDeclaration(declaration)) {
		return {
			name: symbol.name,
			kind: "type",
			doc: docOf(symbol, checker),
			definition: textOf(declaration.type),
			values: valuesOf(declaration.type),
			fields: [],
		};
	}
	return {
		name: symbol.name,
		kind: "interface",
		doc: docOf(symbol, checker),
		definition: null,
		values: null,
		fields: fieldsOf(checker.getDeclaredTypeOfSymbol(symbol), checker),
	};
}

function eventsOf(symbol: ts.Symbol, checker: ts.TypeChecker): EventReference[] {
	return checker.getPropertiesOfType(checker.getDeclaredTypeOfSymbol(symbol)).map((property) => {
		const declaration = property.valueDeclaration;
		const tuple =
			declaration !== undefined && ts.isPropertySignature(declaration)
				? declaration.type
				: undefined;
		const first = tuple !== undefined && ts.isTupleTypeNode(tuple) ? tuple.elements[0] : undefined;
		const payload = first !== undefined && ts.isNamedTupleMember(first) ? first.type : first;
		if (payload === undefined) {
			throw new Error(`${EVENTS}.${property.name} is not a one-element tuple`);
		}
		return {
			name: property.name,
			doc: docOf(property, checker),
			payload: textOf(payload),
			fields: fieldsOf(checker.getTypeFromTypeNode(payload), checker),
		};
	});
}

export function apiOf(entry: string): Api {
	const config = ts.readConfigFile(join(ROOT, "tsconfig.json"), (file) => ts.sys.readFile(file));
	const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, ROOT);
	const program = ts.createProgram([entry], { ...options, noEmit: true });
	const problems = ts.getPreEmitDiagnostics(program);
	if (problems.length > 0) {
		throw new Error(
			ts.formatDiagnostics(problems, {
				getCanonicalFileName: (name) => name,
				getCurrentDirectory: () => ROOT,
				getNewLine: () => "\n",
			}),
		);
	}
	const checker = program.getTypeChecker();
	const source = program.getSourceFile(entry);
	const moduleSymbol = source === undefined ? undefined : checker.getSymbolAtLocation(source);
	if (moduleSymbol === undefined) {
		throw new Error(`${entry} is not a module`);
	}
	const api: Api = { functions: [], constants: [], types: [], events: [] };
	for (const exported of checker.getExportsOfModule(moduleSymbol)) {
		const symbol =
			exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
		const name = exported.name;
		if (name === "default") {
			continue;
		}
		if (symbol.flags & (ts.SymbolFlags.Interface | ts.SymbolFlags.TypeAlias)) {
			api.types.push(typeOf(symbol, checker));
			if (name === EVENTS) {
				api.events = eventsOf(symbol, checker);
			}
			continue;
		}
		const signature = checker.getTypeOfSymbol(symbol).getCallSignatures()[0];
		if (symbol.flags & ts.SymbolFlags.Function && signature !== undefined) {
			api.functions.push(functionOf(name, symbol, signature, checker));
		} else if (symbol.flags & ts.SymbolFlags.Variable) {
			api.constants.push({ name, type: typeTextOf(symbol, checker), doc: docOf(symbol, checker) });
		}
	}
	return api;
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

export function referenceOf(root: string = ROOT): Reference {
	const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
		name: string;
		version: string;
		peerDependencies?: Record<string, string>;
	};
	const api = apiOf(join(root, "lib", "main.ts"));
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
	const reference = referenceOf();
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
