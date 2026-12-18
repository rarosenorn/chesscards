import { getSchema, getText, getTextSerializersFromSchema } from "@tiptap/core"
import { DOMSerializer, Node } from "@tiptap/pm/model"
import { generateHTML } from "@tiptap/html"
import Document from "@tiptap/extension-document"
import Text from "@tiptap/extension-text"
import Paragraph from "@tiptap/extension-paragraph"
import HardBreak from "@tiptap/extension-hard-break"
import Bold from "@tiptap/extension-bold"
import Italic from "@tiptap/extension-italic"
import { BulletList, OrderedList, ListItem } from "@tiptap/extension-list"
import { MoveRef } from "./tiptap-move-ref.js"
import { Heading } from "./tiptap-heading.js"

// MoveRef is here for the cards, not the editor: a move written in the text
// renders as its own span, which study and browse turn into a click on the
// board it names (see tiptap-move-ref.js). Heading is an intro page's alone
// (tiptap-heading.js).
const generateExtensions = [Document, Paragraph, HardBreak, Text, Bold, Italic, OrderedList, BulletList, ListItem, MoveRef, Heading
]
let schema = null;
let serializer = null;
let textSerializers = null;
const cachedSchema = () => {
	if (!schema) {
		schema = getSchema(generateExtensions);
		textSerializers = getTextSerializersFromSchema(schema);
	}
	return schema;
}

const ttGenerateHTML = JSONdoc => {
	if (typeof window === "undefined") return generateHTML(JSONdoc, generateExtensions);
	const schema = cachedSchema();
	serializer ??= DOMSerializer.fromSchema(schema);
	const wrap = document.createElement("div");
	serializer.serializeFragment(Node.fromJSON(schema, JSONdoc).content, { document }, wrap);
	return wrap.innerHTML;
}

const ttGenerateText = JSONdoc =>
	getText(Node.fromJSON(cachedSchema(), JSONdoc), { blockSeparator: "\n\n", textSerializers });

export { ttGenerateHTML, ttGenerateText }
