/**
 * Search Results Response - Search results
 */

import { Packet } from '../ec/packet/Packet';
import { ECTagName, type ECSearchFileDownloadStatus } from '../ec/Codes';
import { findNumericTag, findTag } from '../ec/tag/Tag';
import { tagOwnNumericValue } from './utils';

/** One of the names a file was found under, with the sources that share it by that name. */
export interface SearchResultChild {
	fileName: string;
	sourceCount: number;
	completeSourceCount: number;
}

export interface SearchResultsResponse {
	files: {
		/** With several names, the most shared one. */
		fileName: string;
		hash: Buffer;
		sizeFull: number;
		downloadStatus: ECSearchFileDownloadStatus;
		completeSourceCount: number;
		sourceCount: number;
		/** Every name of a file found under several, `fileName` included. Needs aMule 3.1.0 or later. */
		children?: SearchResultChild[];
	}[];
}

export class SearchResultsResponseParser {
	static fromPacket(packet: Packet): SearchResultsResponse {
		const files: SearchResultsResponse['files'] = [];
		const filesByEcid = new Map<number, SearchResultsResponse['files'][number]>();
		const children: { parentEcid: number; child: SearchResultChild }[] = [];

		// Find all search result tags
		const searchFileTags = packet.tags.filter((tag) => tag.name === ECTagName.EC_TAG_SEARCHFILE);

		for (const fileTag of searchFileTags) {
			const nestedTags = fileTag.nestedTags || [];

			// Extract file information
			const fileNameTag = findTag(nestedTags, ECTagName.EC_TAG_PARTFILE_NAME);
			const hashTag = findTag(nestedTags, ECTagName.EC_TAG_PARTFILE_HASH);
			const sizeTag = findNumericTag(nestedTags, ECTagName.EC_TAG_PARTFILE_SIZE_FULL);
			const sourceCountTag = findNumericTag(nestedTags, ECTagName.EC_TAG_PARTFILE_SOURCE_COUNT);
			const completeSourcesTag = findNumericTag(nestedTags, ECTagName.EC_TAG_PARTFILE_SOURCE_COUNT_XFER);
			const downloadStatusTag = findNumericTag(nestedTags, ECTagName.EC_TAG_PARTFILE_STATUS);
			const parentTag = findNumericTag(nestedTags, ECTagName.EC_TAG_SEARCH_PARENT);

			if (!fileNameTag || !hashTag) continue;

			const completeSourceCount = completeSourcesTag ? completeSourcesTag.getInt() : 0;
			const sourceCount = sourceCountTag ? sourceCountTag.getInt() : 0;

			// A child is the same file under one of its names; it holds its parent's ECID
			if (parentTag) {
				children.push({ parentEcid: parentTag.getInt(), child: { fileName: fileNameTag.getValue(), sourceCount, completeSourceCount } });
				continue;
			}

			const file: SearchResultsResponse['files'][number] = {
				fileName: fileNameTag.getValue(),
				hash: hashTag.getValue(),
				sizeFull: sizeTag ? Number(sizeTag.getLong()) : 0,
				downloadStatus: downloadStatusTag ? downloadStatusTag.getInt() : 0,
				completeSourceCount,
				sourceCount,
			};
			files.push(file);

			const ecid = tagOwnNumericValue(fileTag);
			if (ecid !== undefined) filesByEcid.set(ecid, file);
		}

		for (const { parentEcid, child } of children) {
			const parent = filesByEcid.get(parentEcid);
			if (parent) (parent.children ??= []).push(child);
		}

		return { files };
	}
}
