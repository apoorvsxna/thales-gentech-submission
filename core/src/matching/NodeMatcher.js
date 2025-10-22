/**
 * Matches AST nodes with support for wildcards and metavariables.
 * Core pattern matching engine for the SAST tool.
 */
export class NodeMatcher {
    /** Wildcard symbol for matching any number of nodes */
    static WILDCARD_SYMBOL = '$$$';

    /**
     * Checks if node is a wildcard.
     * @param {Object} node - AST node to check
     * @returns {boolean} True if wildcard
     */
    isWildcard(node) {
        return node && node.text.trim() === NodeMatcher.WILDCARD_SYMBOL;
    }

    /**
     * Checks if node is a metavariable (starts with $).
     * @param {Object} node - AST node to check
     * @returns {boolean} True if metavariable
     */
    isMetavariable(node) {
        if (this.isWildcard(node)) {
            return false;
        }
        return node && node.type === 'identifier' && node.text.startsWith('$');
    }

    /**
     * Checks if node is a semicolon.
     * @param {Object} node - AST node
     * @returns {boolean} True if semicolon
     */
    isSemicolonNode(node) {
        return node && node.type === ';';
    }

    /**
     * Checks if node is a member expression (e.g., obj.property).
     * @param {Object} node - AST node
     * @returns {boolean} True if member expression
     */
    isMemberExpression(node) {
        return node && node.type === 'member_expression';
    }

    /**
     * Gets complete text content of a node and its children.
     * @param {Object} node - AST node
     * @returns {string} Concatenated text
     */
    getNodeText(node) {
        if (!node) return '';
        
        if (node.childCount === 0) {
            return node.text;
        }
        
        let text = '';
        for (let i = 0; i < node.childCount; i++) {
            const child = node.child(i);
            if (child && (child.isNamed || !this.isSemicolonNode(child))) {
                text += this.getNodeText(child);
            }
        }
        return text;
    }

    /**
     * Extracts object and property from member expression.
     * @param {Object} node - Member expression node
     * @returns {Object|null} {object, property} or null if invalid
     */
    getMemberParts(node) {
        if (!this.isMemberExpression(node)) {
            return null;
        }
        
        // Structure: child(0)=object, child(1)=dot, child(2)=property
        const object = node.child(0);
        const property = node.child(2);
        
        if (!object || !property) {
            return null;
        }

        // Normalize property_identifier to identifier
        let normalizedProperty = property;
        if (property.type === 'property_identifier') {
            normalizedProperty = {
                type: 'identifier',
                text: property.text,
                startIndex: property.startIndex,
                endIndex: property.endIndex,
                childCount: property.childCount,
                child: property.child,
                isNamed: property.isNamed
            };
        }
        
        return { object, property: normalizedProperty };
    }

    /**
     * Matches member expressions with nested members and metavariables.
     * @param {Object} sourceNode - Source member expression
     * @param {Object} patternNode - Pattern member expression
     * @param {Object} [currentMetavars={}] - Current metavariable bindings
     * @returns {Object} {matches: boolean, metavariables: Object}
     */
    matchMemberExpression(sourceNode, patternNode, currentMetavars = {}) {
        const sourceParts = this.getMemberParts(sourceNode);
        const patternParts = this.getMemberParts(patternNode);
        
        if (!sourceParts || !patternParts) {
            return { matches: false, metavariables: currentMetavars };
        }

        let updatedMetavars = { ...currentMetavars };

        // Match object part
        if (this.isMemberExpression(patternParts.object)) {
            if (!this.isMemberExpression(sourceParts.object)) {
                return { matches: false, metavariables: currentMetavars };
            }
            
            const objectResult = this.matchMemberExpression(
                sourceParts.object,
                patternParts.object,
                updatedMetavars
            );
            
            if (!objectResult.matches) {
                return { matches: false, metavariables: currentMetavars };
            }
            
            updatedMetavars = { ...updatedMetavars, ...objectResult.metavariables };
        } else if (this.isMetavariable(patternParts.object)) {
            const metavarName = patternParts.object.text;
            const objectText = this.getNodeText(sourceParts.object);
            
            if (updatedMetavars[metavarName] && updatedMetavars[metavarName] !== objectText) {
                return { matches: false, metavariables: currentMetavars };
            }
            
            updatedMetavars = { ...updatedMetavars, [metavarName]: objectText };
        } else {
            const objectResult = this.equalsWithMetavars(
                sourceParts.object,
                patternParts.object,
                updatedMetavars
            );
            
            if (!objectResult.matches) {
                return { matches: false, metavariables: currentMetavars };
            }
            
            updatedMetavars = { ...updatedMetavars, ...objectResult.metavariables };
        }
        
        // Match property part
        if (this.isMetavariable(patternParts.property)) {
            const metavarName = patternParts.property.text;
            const propertyText = this.getNodeText(sourceParts.property);
            
            if (updatedMetavars[metavarName] && updatedMetavars[metavarName] !== propertyText) {
                return { matches: false, metavariables: currentMetavars };
            }
            
            updatedMetavars = { ...updatedMetavars, [metavarName]: propertyText };
        } else {
            const propertyResult = this.equalsWithMetavars(
                sourceParts.property,
                patternParts.property,
                updatedMetavars
            );
            
            if (!propertyResult.matches) {
                return { matches: false, metavariables: currentMetavars };
            }
            
            updatedMetavars = { ...updatedMetavars, ...propertyResult.metavariables };
        }
        
        return { 
            matches: true,
            metavariables: updatedMetavars
        };
    }

    /**
     * Compares two nodes with metavariable support.
     * Core matching algorithm.
     * @param {Object} node1 - Source AST node
     * @param {Object} node2 - Pattern AST node
     * @param {Object} [currentMetavars={}] - Current metavariable bindings
     * @returns {Object} {matches: boolean, metavariables: Object, consumedNodes?: number}
     */
    equalsWithMetavars(node1, node2, currentMetavars = {}) {
        if (!node1 || !node2) {
            return { matches: false };
        }

        // Semicolons are always compatible
        if (this.isSemicolonNode(node1) || this.isSemicolonNode(node2)) {
            return { matches: true, metavariables: currentMetavars };
        }

        // Wildcard matches anything
        if (this.isWildcard(node2)) {
            return {
                matches: true,
                metavariables: currentMetavars,
                consumedNodes: 0
            };
        }
        
        // Metavariable handling
        if (this.isMetavariable(node2)) {
            const metavarName = node2.text;
            const nodeText = this.getNodeText(node1);

            if (!currentMetavars[metavarName]) {
                return {
                    matches: true,
                    metavariables: { ...currentMetavars, [metavarName]: nodeText }
                };
            } else {
                return {
                    matches: currentMetavars[metavarName] === nodeText,
                    metavariables: currentMetavars
                };
            }
        }

        // Member expression special handling
        if (this.isMemberExpression(node2)) {
            if (!this.isMemberExpression(node1)) {
                return { matches: false, metavariables: currentMetavars };
            }
            return this.matchMemberExpression(node1, node2, currentMetavars);
        }
        
        // Normalize property_identifier to identifier
        const type1 = node1.type === 'property_identifier' ? 'identifier' : node1.type;
        const type2 = node2.type === 'property_identifier' ? 'identifier' : node2.type;
        
        if (type1 !== type2) {
            return { matches: false, metavariables: currentMetavars };
        }
        
        // Leaf nodes: compare text directly
        if (node1.childCount === 0) {
            return {
                matches: node1.text === node2.text,
                metavariables: currentMetavars
            };
        }
        
        // Recurse into children
        return this.compareChildren(node1, node2, currentMetavars);
    }

    /**
     * Compares children of two nodes.
     * @private
     * @param {Object} node1 - Source node
     * @param {Object} node2 - Pattern node
     * @param {Object} currentMetavars - Current metavariable bindings
     * @returns {Object} {matches: boolean, metavariables: Object}
     */
    compareChildren(node1, node2, currentMetavars) {
        let currentMetavariables = { ...currentMetavars };
        let sourceIndex = 0;
        let patternIndex = 0;
        
        while (patternIndex < node2.childCount) {
            // Skip semicolons in pattern
            while (patternIndex < node2.childCount && 
                   this.isSemicolonNode(node2.child(patternIndex))) {
                patternIndex++;
            }
            
            // Skip semicolons in source
            while (sourceIndex < node1.childCount && 
                   this.isSemicolonNode(node1.child(sourceIndex))) {
                sourceIndex++;
            }
            
            if (patternIndex >= node2.childCount) break;
            
            const patternChild = node2.child(patternIndex);
            
            if (this.isWildcard(patternChild)) {
                const result = this.handleWildcardMatch(
                    node1,
                    node2,
                    sourceIndex,
                    patternIndex,
                    currentMetavariables
                );
                if (result.matches) return result;
                return { matches: false };
            } else {
                if (sourceIndex >= node1.childCount) {
                    return { matches: false };
                }
                
                const sourceChild = node1.child(sourceIndex);
                const childResult = this.equalsWithMetavars(
                    sourceChild,
                    patternChild,
                    currentMetavariables
                );
                
                if (!childResult.matches) {
                    return { matches: false };
                }
                
                currentMetavariables = childResult.metavariables;
                sourceIndex++;
                patternIndex++;
            }
        }
        
        // Skip remaining semicolons
        while (sourceIndex < node1.childCount && 
               this.isSemicolonNode(node1.child(sourceIndex))) {
            sourceIndex++;
        }
        
        return {
            matches: sourceIndex === node1.childCount,
            metavariables: currentMetavariables
        };
    }

    /**
     * Handles wildcard matching against remaining nodes.
     * @private
     * @param {Object} node1 - Source node
     * @param {Object} node2 - Pattern node
     * @param {number} sourceIndex - Current source index
     * @param {number} patternIndex - Current pattern index
     * @param {Object} currentMetavars - Current metavariable bindings
     * @returns {Object} {matches: boolean, metavariables: Object}
     */
    handleWildcardMatch(node1, node2, sourceIndex, patternIndex, currentMetavars) {
        const remainingPattern = node2.child(patternIndex + 1);
        if (!remainingPattern) {
            return {
                matches: true,
                metavariables: currentMetavars
            };
        }
        
        while (sourceIndex < node1.childCount) {
            // Skip semicolons
            if (this.isSemicolonNode(node1.child(sourceIndex))) {
                sourceIndex++;
                continue;
            }
            
            const nextSourceNode = node1.child(sourceIndex);
            const nextResult = this.equalsWithMetavars(
                nextSourceNode,
                remainingPattern,
                currentMetavars
            );
            
            if (nextResult.matches) {
                return nextResult;
            }
            sourceIndex++;
        }
        return { matches: false };
    }
}
