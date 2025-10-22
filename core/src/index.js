/**
 * Judge Core Library
 * 
 * A modular static analysis security testing (SAST) library for JavaScript.
 * Provides rule-based pattern matching and data flow analysis.
 * 
 * @module judge-core
 */

// Main analyzer interface
export { Analyzer } from './Analyzer.js';

// Module exports for advanced usage
export * from './config/index.js';
export * from './matching/index.js';
export * from './analysis/index.js';
export * from './dataflow/index.js';

/**
 * Quick start example:
 * 
 * ```javascript
 * import { Analyzer } from 'judge-core';
 * 
 * const analyzer = new Analyzer();
 * const rules = analyzer.loadRules(yamlContent);
 * const results = await analyzer.scan(sourceCode, rules);
 * ```
 */
