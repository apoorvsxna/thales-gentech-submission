import yaml from "js-yaml";

/**
 * A utility class for parsing and validating rules from YAML content.
 */
export class RuleParser {
    /**
     * Loads and parses rules from YAML content.
     * 
     * @param {string} yamlContent - The YAML content containing the rules.
     * @returns {Array<Object>} An array of parsed rules.
     * @throws {Error} If the input is invalid or parsing fails.
     */
    loadRules(yamlContent) {
        if (typeof yamlContent !== "string") {
            throw new Error("Invalid input: yamlContent must be a string.");
        }

        try {
            const rules = yaml.load(yamlContent);
            if (!rules) {
                throw new Error("Parsed rules are undefined or null.");
            }

            if (!Array.isArray(rules)) {
                return [rules];
            }

            return rules;
        } catch (error) {
            throw new Error(`Failed to parse rules: ${error.message}`);
        }
    }

    /**
     * Validates a pattern object and its nested context patterns.
     * 
     * @param {Object} patternObj - The pattern object to validate.
     * @param {string} [path="rule"] - The current validation path for error reporting.
     * @throws {Error} If the pattern object or its context patterns are invalid.
     */
    validatePattern(patternObj, path = "rule") {
        if (!patternObj || typeof patternObj !== "object") {
            throw new Error(`Invalid pattern object at ${path}: Must be an object.`);
        }

        // Handle 'any' operator
        if (patternObj.any) {
            if (!Array.isArray(patternObj.any)) {
                throw new Error(`'any' operator at ${path} must be an array of patterns.`);
            }

            if (patternObj.any.length === 0) {
                throw new Error(`'any' operator at ${path} must contain at least one pattern.`);
            }

            // Validate each pattern in the 'any' array
            patternObj.any.forEach((pattern, index) => {
                this.validatePattern(pattern, `${path}.any[${index}]`);
            });
            return;
        }

        if (!patternObj.pattern) {
            throw new Error(`Pattern must be defined at ${path}.`);
        }

        const contextTypes = ["inside", "has", "follows", "precedes", "contains", "not"];

        for (const contextType of contextTypes) {
            if (patternObj[contextType]) {
                this.validatePattern(patternObj[contextType], `${path}.${contextType}`);
            }
        }
    }

    /**
     * Validates a propagator object in a dataflow rule
     * 
     * @param {Object} propagator - The propagator object to validate
     * @throws {Error} If the propagator is invalid
     */
    validatePropagator(propagator) {
        if (!propagator.pattern || typeof propagator.pattern !== "string") {
            throw new Error("Propagator must have a valid pattern string");
        }

        if (!propagator.propagateTo || typeof propagator.propagateTo !== "string") {
            throw new Error("Propagator must have a valid propagateTo metavariable");
        }

        if (!propagator.propagateTo.startsWith('$')) {
            throw new Error("propagateTo must be a metavariable (start with $)");
        }
    }

    /**
     * Validates a rule object for required properties and nested pattern validation.
     * 
     * @param {Object} rule - The rule object to validate.
     * @throws {Error} If the rule is invalid or its nested patterns fail validation.
     */
    validateRule(rule) {
        if (!rule || typeof rule !== "object") {
            throw new Error("Invalid rule: Must be an object.");
        }

        if (!rule.id || typeof rule.id !== "string") {
            throw new Error("Rule must have a valid id (string).");
        }

        if (!rule.message || typeof rule.message !== "string") {
            throw new Error("Rule must have a valid message (string).");
        }

        if (!rule.severity) {
            throw new Error("Rule must have a severity");
        }

        try {
            if (rule.dataflow) {
                if (!rule.source || !rule.sink) {
                    throw new Error("Dataflow rules must have source and sink patterns");
                }

                // Handle arrays of patterns
                const sources = Array.isArray(rule.source) ? rule.source : [rule.source];
                const sinks = Array.isArray(rule.sink) ? rule.sink : [rule.sink];
                const sanitizers = rule.sanitizer ? (Array.isArray(rule.sanitizer) ? rule.sanitizer : [rule.sanitizer]) : [];

                // Validate propagator(s) if present
                if (rule.propagator) {
                    const propagators = Array.isArray(rule.propagator) ? rule.propagator : [rule.propagator];
                    
                    if (propagators.length === 0) {
                        throw new Error("Propagator array must not be empty");
                    }

                    propagators.forEach((prop, index) => {
                        try {
                            this.validatePropagator(prop);
                            // Also validate the pattern structure
                            this.validatePattern({
                                pattern: prop.pattern
                            }, `propagator[${index}]`);
                        } catch (error) {
                            throw new Error(`Invalid propagator at index ${index}: ${error.message}`);
                        }
                    });
                }

                sources.forEach(source => this.validatePattern(source));
                sinks.forEach(sink => this.validatePattern(sink));
                sanitizers.forEach(sanitizer => this.validatePattern(sanitizer));
            } else {
                if (!rule.rule || typeof rule.rule !== "object") {
                    throw new Error("Rule must have either a rule object or dataflow flag.");
                }
                this.validatePattern(rule.rule);
            }
        } catch (error) {
            throw new Error(`Rule validation failed for rule id '${rule.id}': ${error.message}`);
        }
    }
}