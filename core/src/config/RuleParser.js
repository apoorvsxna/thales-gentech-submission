import yaml from "js-yaml";

/**
 * Handles parsing of YAML rule files.
 * Focuses purely on loading and parsing without validation.
 */
export class RuleParser {
    /**
     * Parses YAML content into JavaScript objects.
     * @param {string} yamlContent - YAML string containing rule definitions
     * @returns {Array<Object>} Array of parsed rule objects
     * @throws {Error} If parsing fails or content is invalid
     */
    parse(yamlContent) {
        if (typeof yamlContent !== "string") {
            throw new Error("Invalid input: yamlContent must be a string");
        }

        if (!yamlContent.trim()) {
            throw new Error("Cannot parse empty YAML content");
        }

        try {
            const parsed = yaml.load(yamlContent);
            
            if (parsed === undefined || parsed === null) {
                throw new Error("Parsed rules are undefined or null");
            }

            // Normalize to array format
            return Array.isArray(parsed) ? parsed : [parsed];
        } catch (error) {
            if (error.name === 'YAMLException') {
                throw new Error(`YAML parsing error: ${error.message}`);
            }
            throw new Error(`Failed to parse rules: ${error.message}`);
        }
    }

    /**
     * Loads rules from YAML string (alias for parse for backward compatibility).
     * @deprecated Use parse() instead
     * @param {string} yamlContent - YAML string
     * @returns {Array<Object>} Parsed rules
     */
    loadRules(yamlContent) {
        return this.parse(yamlContent);
    }
}
