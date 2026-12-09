// Token names the ported constructs emit. `mdast-util-directive` reads the directive names, so
// they keep upstream's spelling (`micromark-extension-directive` 4.0.0, index.d.ts). The leaf
// directive is not registered (S8 decides), so its names are absent.

declare module "micromark-util-types" {
	interface TokenTypeMap {
		directiveContainer: "directiveContainer";
		directiveContainerAttributes: "directiveContainerAttributes";
		directiveContainerAttributesMarker: "directiveContainerAttributesMarker";
		directiveContainerAttribute: "directiveContainerAttribute";
		directiveContainerAttributeId: "directiveContainerAttributeId";
		directiveContainerAttributeIdMarker: "directiveContainerAttributeIdMarker";
		directiveContainerAttributeIdValue: "directiveContainerAttributeIdValue";
		directiveContainerAttributeClass: "directiveContainerAttributeClass";
		directiveContainerAttributeClassMarker: "directiveContainerAttributeClassMarker";
		directiveContainerAttributeClassValue: "directiveContainerAttributeClassValue";
		directiveContainerAttributeName: "directiveContainerAttributeName";
		directiveContainerAttributeInitializerMarker: "directiveContainerAttributeInitializerMarker";
		directiveContainerAttributeValueLiteral: "directiveContainerAttributeValueLiteral";
		directiveContainerAttributeValue: "directiveContainerAttributeValue";
		directiveContainerAttributeValueMarker: "directiveContainerAttributeValueMarker";
		directiveContainerAttributeValueData: "directiveContainerAttributeValueData";
		directiveContainerContent: "directiveContainerContent";
		directiveContainerFence: "directiveContainerFence";
		directiveContainerName: "directiveContainerName";
		directiveContainerSequence: "directiveContainerSequence";

		directiveText: "directiveText";
		directiveTextAttributes: "directiveTextAttributes";
		directiveTextAttributesMarker: "directiveTextAttributesMarker";
		directiveTextAttribute: "directiveTextAttribute";
		directiveTextAttributeId: "directiveTextAttributeId";
		directiveTextAttributeIdMarker: "directiveTextAttributeIdMarker";
		directiveTextAttributeIdValue: "directiveTextAttributeIdValue";
		directiveTextAttributeClass: "directiveTextAttributeClass";
		directiveTextAttributeClassMarker: "directiveTextAttributeClassMarker";
		directiveTextAttributeClassValue: "directiveTextAttributeClassValue";
		directiveTextAttributeName: "directiveTextAttributeName";
		directiveTextAttributeInitializerMarker: "directiveTextAttributeInitializerMarker";
		directiveTextAttributeValueLiteral: "directiveTextAttributeValueLiteral";
		directiveTextAttributeValue: "directiveTextAttributeValue";
		directiveTextAttributeValueMarker: "directiveTextAttributeValueMarker";
		directiveTextAttributeValueData: "directiveTextAttributeValueData";
		directiveTextLabel: "directiveTextLabel";
		directiveTextLabelMarker: "directiveTextLabelMarker";
		directiveTextLabelString: "directiveTextLabelString";

		highlight: "highlight";
		highlightSequence: "highlightSequence";
		highlightSequenceTemporary: "highlightSequenceTemporary";
		highlightText: "highlightText";
	}
}

export {};
