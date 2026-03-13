import * as vscode from "vscode";
import { GoToDefinitionTool } from "./goToDefinition.js";
import { FindReferencesTool } from "./findReferences.js";
import { HoverTool } from "./hover.js";
import { TypeDefinitionTool } from "./typeDefinition.js";
import { ImplementationTool } from "./implementation.js";
import { DocumentSymbolsTool } from "./documentSymbols.js";
import { WorkspaceSymbolsTool } from "./workspaceSymbols.js";
import { CallHierarchyTool } from "./callHierarchy.js";
import { TypeHierarchyTool } from "./typeHierarchy.js";
import { FindSymbolTool } from "./findSymbol.js";
import { DeclarationTool } from "./declaration.js";
import { DiagnosticsTool } from "./diagnostics.js";
import { InlayHintsTool } from "./inlayHints.js";

export function registerAllTools(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.lm.registerTool("lsp_goToDefinition", new GoToDefinitionTool()),
    vscode.lm.registerTool("lsp_findReferences", new FindReferencesTool()),
    vscode.lm.registerTool("lsp_hover", new HoverTool()),
    vscode.lm.registerTool("lsp_typeDefinition", new TypeDefinitionTool()),
    vscode.lm.registerTool("lsp_implementation", new ImplementationTool()),
    vscode.lm.registerTool("lsp_documentSymbols", new DocumentSymbolsTool()),
    vscode.lm.registerTool("lsp_workspaceSymbols", new WorkspaceSymbolsTool()),
    vscode.lm.registerTool("lsp_callHierarchy", new CallHierarchyTool()),
    vscode.lm.registerTool("lsp_typeHierarchy", new TypeHierarchyTool()),
    vscode.lm.registerTool("lsp_findSymbol", new FindSymbolTool()),
    vscode.lm.registerTool("lsp_declaration", new DeclarationTool()),
    vscode.lm.registerTool("lsp_diagnostics", new DiagnosticsTool()),
    vscode.lm.registerTool("lsp_inlayHints", new InlayHintsTool())
  );
}
