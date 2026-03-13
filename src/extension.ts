import * as vscode from "vscode";
import { registerAllTools } from "./tools/index.js";

export function activate(context: vscode.ExtensionContext): void {
  console.log("LSP for Copilot: activating, registering", 10, "tools");
  registerAllTools(context);
  console.log("LSP for Copilot: all tools registered");
}

export function deactivate(): void {
  // cleanup if needed
}
