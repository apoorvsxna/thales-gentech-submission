import { RuleParser } from "./RuleParser.js";
import { NodeAnalyzer } from "./NodeAnalyzer.js";
import { ContextMatcher } from "./ContextMatcher.js";
import { DataFlowEngine } from "../data-flow/DataFlowEngine.js";

/**
 * Orchestrates the rule analysis process with optimizations for parallel processing.
 * Manages the parsing, analysis, and matching of rules against source code with
 * configurable parallel processing capabilities.
 */
export class RuleAnalyzer {
  /**
   * Creates a new RuleAnalyzer instance.
   * @param {Object} patternFinder - Pattern finder object that implements the find method
   * @param {Function} patternFinder.find - Method to find patterns in source code
   * @throws {Error} If patternFinder is invalid or missing find method
   */
  constructor(patternFinder) {
    if (!patternFinder || typeof patternFinder.find !== "function") {
        throw new Error("Invalid input: patternFinder must be an object with a find method.");
    }
    this.ruleParser = new RuleParser();
    this.nodeAnalyzer = new NodeAnalyzer();
    this.contextMatcher = new ContextMatcher(patternFinder);
    this.dataFlowEngine = new DataFlowEngine(patternFinder);

    // Parallel processing configuration
    this.maxConcurrentRules = 4;
    this.minRulesForParallel = 10;
}

  /**
   * Sets the maximum number of concurrent rules to process.
   * @param {number} value - The new maximum concurrent rules value
   * @throws {Error} If the value is not a positive integer
   */
  setMaxConcurrentRules(value) {
      if (!Number.isInteger(value) || value < 1) {
          throw new Error("Invalid maxConcurrentRules: Must be a positive integer");
      }
      if (value > 20) {
          console.warn("Warning: Setting maxConcurrentRules above 20 may impact performance");
      }
      this.maxConcurrentRules = value;
  }

  /**
   * Gets the current maximum concurrent rules setting
   * @returns {number} The current maxConcurrentRules value
   */
  getMaxConcurrentRules() {
      return this.maxConcurrentRules;
  }

  /**
   * Loads and parses rules from YAML content.
   * @param {string} yamlContent - YAML string containing rule definitions
   * @returns {Array<Object>} Array of parsed rule objects
   * @throws {Error} If yamlContent is invalid or parsing fails
   */
  loadRules(yamlContent) {
      if (typeof yamlContent !== "string") {
          throw new Error("Invalid input: yamlContent must be a string.");
      }
      try {
          return this.ruleParser.loadRules(yamlContent);
      } catch (error) {
          throw new Error(`Error in loadRules: ${error.message}`);
      }
  }

  /**
   * Processes a single rule against the source code.
   * @private
   * @param {string} sourceCode - The source code to analyze
   * @param {Object} rule - The rule to process
   * @returns {Promise<Array<Object>>} Array of matches with their details
   * @throws {Error} If rule processing fails
   */
  async processRule(sourceCode, rule) {
    try {
        if (rule.dataflow) {
            const dataflowMatches = await this.dataFlowEngine.analyze(sourceCode, rule);
            return dataflowMatches.map(match => ({
                ruleId: rule.id,
                severity: rule.severity,
                message: rule.message,
                startLine: this.nodeAnalyzer.getLineNumbers(sourceCode, match.source.startIndex, match.source.endIndex).startLine,
                endLine: this.nodeAnalyzer.getLineNumbers(sourceCode, match.sink.endIndex, match.sink.endIndex).endLine,
                matchedText: this.nodeAnalyzer.getAccurateMatchText(match.sink),
                // sinkText: this.nodeAnalyzer.getAccurateMatchText(match.sink),
                // variableText: this.nodeAnalyzer.getAccurateMatchText(match.variable),
            }));
        } else {
            const validMatches = await this.contextMatcher.findValidMatches(sourceCode, rule.rule);
            return validMatches.map(match => ({
                ruleId: rule.id,
                severity: rule.severity,
                message: rule.message,
                startLine: this.nodeAnalyzer.getLineNumbers(sourceCode, match.node.startIndex, match.node.endIndex).startLine,
                endLine: this.nodeAnalyzer.getLineNumbers(sourceCode, match.node.startIndex, match.node.endIndex).endLine,
                matchedText: this.nodeAnalyzer.getAccurateMatchText(match.node),
                metavariables: match.metavariables,
            }));
        }
    } catch (error) {
        throw new Error(`Error processing rule ${rule.id}: ${error.message}`);
    }
}

  /**
   * Processes multiple rules in parallel batches.
   * @private
   * @param {string} sourceCode - The source code to analyze
   * @param {Array<Object>} rules - Array of rules to process
   * @returns {Promise<Array<Object>>} Combined results from all processed rules
   */
  async processRulesInParallel(sourceCode, rules) {
      const results = [];
      const batchSize = this.maxConcurrentRules;

      for (let i = 0; i < rules.length; i += batchSize) {
          const batch = rules.slice(i, Math.min(i + batchSize, rules.length));
          const batchPromises = batch.map(rule => this.processRule(sourceCode, rule));

          const batchResults = await Promise.all(batchPromises);
          results.push(...batchResults.flat());
      }
      return results;
  }

  /**
   * Determines if parallel processing should be used based on rule count.
   * @private
   * @param {Array<Object>} rules - Array of rules to process
   * @returns {boolean} True if parallel processing should be used
   */
  shouldUseParallel(rules) {
      return rules.length >= this.minRulesForParallel;
  }

  /**
   * Processes rules one at a time sequentially.
   * @private
   * @param {string} sourceCode - The source code to analyze
   * @param {Array<Object>} rules - Array of rules to process
   * @returns {Promise<Array<Object>>} Combined results from all processed rules
   */
  async processRulesSequentially(sourceCode, rules) {
      const results = [];
      for (const rule of rules) {
          const ruleResults = await this.processRule(sourceCode, rule);
          results.push(...ruleResults);
      }
      return results;
  }

  /**
   * Scans source code against provided rules using optimal processing strategy.
   * @param {string} sourceCode - The source code to analyze
   * @param {Array<Object>} rules - Array of rules to check against
   * @returns {Promise<Array<Object>>} Array of all rule matches found
   * @throws {Error} If inputs are invalid or scanning fails
   */
  async scan(sourceCode, rules) {
      if (typeof sourceCode !== "string") {
          throw new Error("Invalid input: sourceCode must be a string.");
      }
      if (!Array.isArray(rules)) {
          throw new Error("Invalid input: rules must be an array.");
      }

      try {
          // Validate all rules first
          for (const rule of rules) {
              this.ruleParser.validateRule(rule);
          }

          // Choose between parallel and sequential processing
          const useParallel = this.shouldUseParallel(rules);

          return useParallel ?
              await this.processRulesInParallel(sourceCode, rules) :
              await this.processRulesSequentially(sourceCode, rules);
      } catch (error) {
          throw new Error(`Error in scan: ${error.message}`);
      }
  }
}