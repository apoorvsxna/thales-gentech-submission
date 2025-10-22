import { RuleParser, RuleValidator } from './config/index.js';
import { PatternMatcher } from './matching/index.js';
import { ContextAnalyzer, NodeMetadata } from './analysis/index.js';
import { TaintAnalyzer } from './dataflow/index.js';

/**
 * Main security analyzer interface.
 * Orchestrates rule parsing, validation, pattern matching, and security analysis.
 * Provides a clean, unified API for the Judge SAST tool.
 */
export class Analyzer {
    /**
     * Creates a new Analyzer instance.
     * @param {Object} [options={}] - Configuration options
     * @param {number} [options.maxConcurrentRules=4] - Max rules to process in parallel
     * @param {number} [options.minRulesForParallel=10] - Min rules to trigger parallel processing
     */
    constructor(options = {}) {
        // Initialize core components
        this.ruleParser = new RuleParser();
        this.ruleValidator = new RuleValidator();
        this.patternMatcher = new PatternMatcher();
        this.contextAnalyzer = new ContextAnalyzer(this.patternMatcher);
        this.taintAnalyzer = new TaintAnalyzer(this.contextAnalyzer);
        this.nodeMetadata = new NodeMetadata();

        // Configuration
        this.maxConcurrentRules = options.maxConcurrentRules || 4;
        this.minRulesForParallel = options.minRulesForParallel || 10;
    }

    /**
     * Loads and parses rules from YAML content.
     * @param {string} yamlContent - YAML string containing rule definitions
     * @returns {Array<Object>} Parsed rules
     * @throws {Error} If parsing fails
     */
    loadRules(yamlContent) {
        if (typeof yamlContent !== 'string') {
            throw new Error('Invalid input: yamlContent must be a string');
        }

        try {
            const rules = this.ruleParser.parse(yamlContent);
            
            // Validate all rules
            for (const rule of rules) {
                this.ruleValidator.validate(rule);
            }
            
            return rules;
        } catch (error) {
            throw new Error(`Error loading rules: ${error.message}`);
        }
    }

    /**
     * Scans source code against a set of rules.
     * @param {string} sourceCode - Source code to analyze
     * @param {Array<Object>} rules - Rules to check against
     * @returns {Promise<Array<Object>>} Found security issues
     * @throws {Error} If inputs are invalid or scanning fails
     */
    async scan(sourceCode, rules) {
        if (typeof sourceCode !== 'string') {
            throw new Error('Invalid input: sourceCode must be a string');
        }
        if (!Array.isArray(rules)) {
            throw new Error('Invalid input: rules must be an array');
        }

        try {
            // Validate all rules first
            for (const rule of rules) {
                this.ruleValidator.validate(rule);
            }

            // Choose processing strategy
            const useParallel = this.shouldUseParallel(rules);

            return useParallel ?
                await this.processRulesInParallel(sourceCode, rules) :
                await this.processRulesSequentially(sourceCode, rules);
        } catch (error) {
            throw new Error(`Error during scan: ${error.message}`);
        }
    }

    /**
     * Processes a single rule against source code.
     * @private
     * @param {string} sourceCode - Source code to analyze
     * @param {Object} rule - Rule to process
     * @returns {Promise<Array<Object>>} Matches with details
     */
    async processRule(sourceCode, rule) {
        try {
            if (rule.dataflow) {
                return await this.processDataflowRule(sourceCode, rule);
            } else {
                return await this.processPatternRule(sourceCode, rule);
            }
        } catch (error) {
            throw new Error(`Error processing rule ${rule.id}: ${error.message}`);
        }
    }

    /**
     * Processes a dataflow rule.
     * @private
     */
    async processDataflowRule(sourceCode, rule) {
        const dataflowMatches = await this.taintAnalyzer.analyze(sourceCode, rule);
        
        return dataflowMatches.map(match => {
            const sourceLineInfo = this.nodeMetadata.getLineNumbers(
                sourceCode,
                match.source.startIndex,
                match.source.endIndex
            );
            const sinkLineInfo = this.nodeMetadata.getLineNumbers(
                sourceCode,
                match.sink.startIndex,
                match.sink.endIndex
            );

            return {
                ruleId: rule.id,
                severity: rule.severity,
                message: rule.message,
                startLine: sourceLineInfo.startLine,
                endLine: sinkLineInfo.endLine,
                matchedText: this.nodeMetadata.getNodeText(match.sink),
            };
        });
    }

    /**
     * Processes a pattern-based rule.
     * @private
     */
    async processPatternRule(sourceCode, rule) {
        const validMatches = await this.contextAnalyzer.findValidMatches(sourceCode, rule.rule);
        
        return validMatches.map(match => {
            const lineInfo = this.nodeMetadata.getLineNumbers(
                sourceCode,
                match.node.startIndex,
                match.node.endIndex
            );

            return {
                ruleId: rule.id,
                severity: rule.severity,
                message: rule.message,
                startLine: lineInfo.startLine,
                endLine: lineInfo.endLine,
                matchedText: this.nodeMetadata.getNodeText(match.node),
                metavariables: match.metavariables,
            };
        });
    }

    /**
     * Processes rules in parallel batches.
     * @private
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
     * Processes rules sequentially.
     * @private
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
     * Determines if parallel processing should be used.
     * @private
     */
    shouldUseParallel(rules) {
        return rules.length >= this.minRulesForParallel;
    }

    /**
     * Sets maximum concurrent rules for parallel processing.
     * @param {number} value - New maximum
     * @throws {Error} If value is invalid
     */
    setMaxConcurrentRules(value) {
        if (!Number.isInteger(value) || value < 1) {
            throw new Error('maxConcurrentRules must be a positive integer');
        }
        if (value > 20) {
            console.warn('Warning: maxConcurrentRules above 20 may impact performance');
        }
        this.maxConcurrentRules = value;
    }

    /**
     * Gets current configuration.
     * @returns {Object} Current configuration
     */
    getConfig() {
        return {
            maxConcurrentRules: this.maxConcurrentRules,
            minRulesForParallel: this.minRulesForParallel
        };
    }

    /**
     * Clears internal caches.
     */
    clearCache() {
        this.patternMatcher.clearCache();
    }

    /**
     * Gets cache statistics.
     * @returns {Object} Cache stats
     */
    getCacheStats() {
        return this.patternMatcher.getCacheStats();
    }
}
