import yaml from "js-yaml";

/**
 * A utility class for parsing and validating rules from YAML content.
 */
export class RuleParser {
    /**
     * Loads and parses rules from YAML content.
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
     */
    validatePattern(patternObj, path = "rule") {
        if (!patternObj || typeof patternObj !== "object") {
            // Allow simple string patterns, e.g., `pattern: "foo"`
            if (typeof patternObj === 'string') return;
            throw new Error(`Invalid pattern object at ${path}: Must be an object.`);
        }

        if (patternObj.any) {
            if (!Array.isArray(patternObj.any)) {
                throw new Error(`'any' operator at ${path} must be an array of patterns.`);
            }
            if (patternObj.any.length === 0) {
                throw new Error(`'any' operator at ${path} must contain at least one pattern.`);
            }
            patternObj.any.forEach((pattern, index) => {
                this.validatePattern(pattern, `${path}.any[${index}]`);
            });
            return;
        }

        if (!patternObj.pattern) {
            // Allow complex objects that have other primary keys, like `sanitize`
            if (path.includes('sanitizer') && (patternObj.sanitize)) return;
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

                const sources = Array.isArray(rule.source) ? rule.source : [rule.source];
                const sinks = Array.isArray(rule.sink) ? rule.sink : [rule.sink];
                const sanitizers = rule.sanitizer ? (Array.isArray(rule.sanitizer) ? rule.sanitizer : [rule.sanitizer]) : [];

                if (rule.propagator) {
                    const propagators = Array.isArray(rule.propagator) ? rule.propagator : [rule.propagator];
                    if (propagators.length === 0) throw new Error("Propagator array must not be empty");
                    propagators.forEach((prop, index) => { /* ... validation ... */ });
                }

                sources.forEach(source => this.validatePattern(source, 'source'));
                sinks.forEach(sink => this.validatePattern(sink, 'sink'));

                // Validate the new sanitizer format
                sanitizers.forEach((sanitizer, index) => {
                    const path = `sanitizer[${index}]`;
                    if (typeof sanitizer === 'object' && sanitizer.pattern) {
                        this.validatePattern(sanitizer.pattern, path);
                    } else if (typeof sanitizer !== 'string') {
                         throw new Error(`Invalid sanitizer at ${path}: Must be a string or a valid pattern object.`);
                    }
                    
                    if (typeof sanitizer === 'object' && sanitizer.sanitize) {
                        if (typeof sanitizer.sanitize !== 'string' || !sanitizer.sanitize.startsWith('$')) {
                            throw new Error(`The 'sanitize' property at ${path} must be a string starting with '$' (e.g., '$VAR').`);
                        }
                    }
                });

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