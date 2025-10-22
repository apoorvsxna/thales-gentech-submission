/**
 * Validates security rules for correctness and completeness.
 * Ensures all required fields are present and patterns are properly structured.
 */
export class RuleValidator {
    /**
     * Validates a complete rule object.
     * @param {Object} rule - The rule to validate
     * @throws {Error} If the rule is invalid
     */
    validate(rule) {
        if (!rule || typeof rule !== "object") {
            throw new Error("Invalid rule: Must be an object");
        }

        this.validateMetadata(rule);

        if (rule.dataflow) {
            this.validateDataflowRule(rule);
        } else {
            this.validatePatternRule(rule);
        }
    }

    /**
     * Validates rule metadata (id, message, severity).
     * @private
     * @param {Object} rule - Rule to validate
     * @throws {Error} If metadata is invalid
     */
    validateMetadata(rule) {
        if (!rule.id || typeof rule.id !== "string") {
            throw new Error("Rule must have a valid id (string)");
        }
        if (!rule.message || typeof rule.message !== "string") {
            throw new Error(`Rule '${rule.id}' must have a valid message (string)`);
        }
        if (!rule.severity || typeof rule.severity !== "string") {
            throw new Error(`Rule '${rule.id}' must have a valid severity`);
        }

        const validSeverities = ['error', 'warning', 'info'];
        if (!validSeverities.includes(rule.severity)) {
            console.warn(`Rule '${rule.id}': Severity '${rule.severity}' is non-standard. Expected: ${validSeverities.join(', ')}`);
        }
    }

    /**
     * Validates pattern-based rules.
     * @private
     * @param {Object} rule - Rule to validate
     * @throws {Error} If pattern rule is invalid
     */
    validatePatternRule(rule) {
        if (!rule.rule || typeof rule.rule !== "object") {
            throw new Error(`Rule '${rule.id}' must have a rule object or dataflow flag`);
        }
        
        try {
            this.validatePattern(rule.rule, `rule.${rule.id}`);
        } catch (error) {
            throw new Error(`Rule '${rule.id}' validation failed: ${error.message}`);
        }
    }

    /**
     * Validates dataflow rules (source, sink, sanitizer, propagator).
     * @private
     * @param {Object} rule - Rule to validate
     * @throws {Error} If dataflow rule is invalid
     */
    validateDataflowRule(rule) {
        if (!rule.source || !rule.sink) {
            throw new Error(`Rule '${rule.id}' is a dataflow rule and must have source and sink patterns`);
        }

        try {
            const sources = Array.isArray(rule.source) ? rule.source : [rule.source];
            const sinks = Array.isArray(rule.sink) ? rule.sink : [rule.sink];
            
            sources.forEach((source, idx) => 
                this.validatePattern(source, `rule.${rule.id}.source[${idx}]`)
            );
            sinks.forEach((sink, idx) => 
                this.validatePattern(sink, `rule.${rule.id}.sink[${idx}]`)
            );

            if (rule.sanitizer) {
                this.validateSanitizers(rule);
            }

            if (rule.propagator) {
                this.validatePropagators(rule);
            }
        } catch (error) {
            throw new Error(`Dataflow rule '${rule.id}' validation failed: ${error.message}`);
        }
    }

    /**
     * Validates sanitizer patterns in dataflow rules.
     * @private
     * @param {Object} rule - Rule containing sanitizers
     * @throws {Error} If sanitizer is invalid
     */
    validateSanitizers(rule) {
        const sanitizers = Array.isArray(rule.sanitizer) ? rule.sanitizer : [rule.sanitizer];
        
        sanitizers.forEach((sanitizer, index) => {
            const path = `rule.${rule.id}.sanitizer[${index}]`;
            
            if (typeof sanitizer === 'string') {
                // Simple string pattern is valid
                return;
            }
            
            if (typeof sanitizer === 'object' && sanitizer.pattern) {
                this.validatePattern(sanitizer.pattern, path);
                
                if (sanitizer.sanitize) {
                    if (typeof sanitizer.sanitize !== 'string' || !sanitizer.sanitize.startsWith('$')) {
                        throw new Error(`${path}.sanitize must be a metavariable (start with $)`);
                    }
                }
            } else {
                throw new Error(`Invalid sanitizer at ${path}: Must be a string or pattern object`);
            }
        });
    }

    /**
     * Validates propagator patterns in dataflow rules.
     * @private
     * @param {Object} rule - Rule containing propagators
     * @throws {Error} If propagator is invalid
     */
    validatePropagators(rule) {
        const propagators = Array.isArray(rule.propagator) ? rule.propagator : [rule.propagator];
        
        if (propagators.length === 0) {
            throw new Error(`Rule '${rule.id}': Propagator array must not be empty`);
        }

        propagators.forEach((prop, index) => {
            if (!prop.pattern || typeof prop.pattern !== "string") {
                throw new Error(`Rule '${rule.id}': propagator[${index}] must have a valid pattern string`);
            }
            if (!prop.propagateTo || typeof prop.propagateTo !== "string") {
                throw new Error(`Rule '${rule.id}': propagator[${index}] must have a valid propagateTo metavariable`);
            }
            if (!prop.propagateTo.startsWith('$')) {
                throw new Error(`Rule '${rule.id}': propagator[${index}].propagateTo must be a metavariable (start with $)`);
            }
        });
    }

    /**
     * Validates a pattern object recursively, including context constraints.
     * @param {Object|string} patternObj - Pattern to validate
     * @param {string} path - Current path for error reporting
     * @throws {Error} If pattern is invalid
     */
    validatePattern(patternObj, path = "pattern") {
        // Allow simple string patterns
        if (typeof patternObj === 'string') {
            return;
        }

        if (!patternObj || typeof patternObj !== "object") {
            throw new Error(`Invalid pattern at ${path}: Must be an object or string`);
        }

        // Handle 'any' operator
        if (patternObj.any) {
            if (!Array.isArray(patternObj.any)) {
                throw new Error(`'any' operator at ${path} must be an array`);
            }
            if (patternObj.any.length === 0) {
                throw new Error(`'any' operator at ${path} must contain at least one pattern`);
            }
            patternObj.any.forEach((pattern, index) => {
                this.validatePattern(pattern, `${path}.any[${index}]`);
            });
            return;
        }

        // Allow sanitizer objects without pattern but with sanitize
        if (path.includes('sanitizer') && patternObj.sanitize) {
            return;
        }

        if (!patternObj.pattern) {
            throw new Error(`Pattern must be defined at ${path}`);
        }

        // Validate context constraints recursively
        const contextTypes = ["inside", "has", "follows", "precedes", "contains", "not"];
        for (const contextType of contextTypes) {
            if (patternObj[contextType]) {
                this.validatePattern(patternObj[contextType], `${path}.${contextType}`);
            }
        }
    }

    /**
     * Validates multiple rules at once.
     * @param {Array<Object>} rules - Array of rules to validate
     * @returns {Array<{rule: Object, error: Error|null}>} Validation results
     */
    validateAll(rules) {
        if (!Array.isArray(rules)) {
            throw new Error("Rules must be an array");
        }

        return rules.map(rule => {
            try {
                this.validate(rule);
                return { rule, error: null };
            } catch (error) {
                return { rule, error };
            }
        });
    }
}
