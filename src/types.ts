export interface IPositionInput {
  filePath: string;
  line: number;
  character: number;
}

export interface IQueryInput {
  query: string;
}

export interface IDocumentInput {
  filePath: string;
}

export interface ICallHierarchyInput extends IPositionInput {
  direction: "incoming" | "outgoing" | "both";
}

export interface ITypeHierarchyInput extends IPositionInput {
  direction: "supertypes" | "subtypes" | "both";
}

export interface ResolvedLocation {
  uri: import("vscode").Uri;
  range: import("vscode").Range;
}

export interface ISymbolInput {
  filePath: string;
  symbolName: string;
  /** Optional: run a follow-up LSP action on the found symbol */
  action?: "definition" | "references" | "implementation" | "hover" | "typeDefinition" | "callHierarchy_incoming" | "callHierarchy_outgoing" | "typeHierarchy_subtypes" | "typeHierarchy_supertypes";
}
