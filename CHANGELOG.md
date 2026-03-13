# Changelog

All notable changes to the **LSP for Copilot** extension will be documented in this file.

## [1.0.0] — 2026-03-13

### 🎉 Initial Release

**13 Language Server Protocol tools** for GitHub Copilot Chat:

#### Navigation
- **Go to Definition** (`#definition`) — jump to where a symbol is defined
- **Go to Declaration** (`#declaration`) — jump to the declared type contract
- **Go to Type Definition** (`#typeDef`) — jump to a variable's type definition
- **Find Implementations** (`#impl`) — find all implementations of an interface

#### Search & Discovery
- **Find References** (`#references`) — find every usage of a symbol
- **Document Symbols** (`#symbols`) — list all symbols in a file
- **Workspace Symbols** (`#wsSymbols`) — search symbols across the workspace
- **Find Symbol by Name** (`#findSym`) — locate a symbol by name + chain LSP actions

#### Inspection
- **Hover Information** (`#hover`) — get type signatures, docs, and parameter info
- **Inlay Hints** (`#inlayHints`) — reveal inferred types and parameter labels
- **Diagnostics** (`#diagnostics`) — get errors, warnings, and lint results

#### Hierarchies
- **Call Hierarchy** (`#callHierarchy`) — show incoming/outgoing calls
- **Type Hierarchy** (`#typeHierarchy`) — show supertypes/subtypes
