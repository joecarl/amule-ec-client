import { describe, it, expect } from 'vitest';
import { ECOpCode, ECTagName, ECTagType } from '../src/ec/Codes';
import { Hash16Tag, StringTag, UByteTag, UIntTag, ULongTag, type Tag } from '../src/ec/tag/Tag';
import { Packet } from '../src/ec/packet/Packet';
import { Flags } from '../src/ec/packet/Flags';
import { PacketWriter } from '../src/ec/packet/PacketWriter';
import { PacketParser } from '../src/ec/packet/PacketParser';
import { SearchResultsRequest } from '../src/request/SearchResultsRequest';
import { SearchResultsResponseParser } from '../src/response/SearchResultsResponse';

const HASH_A = Buffer.from('00112233445566778899aabbccddeeff', 'hex');
const HASH_B = Buffer.from('ffeeddccbbaa99887766554433221100', 'hex');

/** A search result as the daemon sends it: the ECID is the tag's own value, a child also names its parent's. */
function searchFileTag(ecid: number, name: string, hash: Buffer, sources: number, complete: number, parentEcid?: number): Tag<any> {
	const nested: Tag<any>[] = [
		new UByteTag(ECTagName.EC_TAG_PARTFILE_SOURCE_COUNT, sources),
		new UByteTag(ECTagName.EC_TAG_PARTFILE_SOURCE_COUNT_XFER, complete),
		new UByteTag(ECTagName.EC_TAG_PARTFILE_STATUS, 0),
		new StringTag(ECTagName.EC_TAG_PARTFILE_NAME, name),
		new ULongTag(ECTagName.EC_TAG_PARTFILE_SIZE_FULL, 1500000000n),
		new Hash16Tag(ECTagName.EC_TAG_PARTFILE_HASH, hash),
	];
	if (parentEcid !== undefined) nested.push(new UIntTag(ECTagName.EC_TAG_SEARCH_PARENT, parentEcid));
	return new UIntTag(ECTagName.EC_TAG_SEARCHFILE, ecid, nested);
}

/** The packet after a trip over the wire. */
function received(tags: Tag<any>[]): Packet {
	return PacketParser.parse(PacketWriter.write(new Packet(ECOpCode.EC_OP_SEARCH_RESULTS, Flags.useUtf8Numbers(), tags)));
}

describe('SearchResultsRequest', () => {
	it('should ask for the children with an empty EC_TAG_SEARCH_PARENT tag', () => {
		const packet = new SearchResultsRequest().buildPacket();

		expect(packet.opCode).toBe(ECOpCode.EC_OP_SEARCH_RESULTS);
		expect(packet.tags.length).toBe(1);
		expect(packet.tags[0].name).toBe(ECTagName.EC_TAG_SEARCH_PARENT);
		expect(packet.tags[0].type).toBe(ECTagType.EC_TAGTYPE_CUSTOM);
		expect(packet.tags[0].getValue().length).toBe(0);

		// The empty tag survives the wire
		const parsed = PacketParser.parse(PacketWriter.write(packet));
		expect(parsed.tags.map((tag) => tag.name)).toEqual([ECTagName.EC_TAG_SEARCH_PARENT]);
	});
});

describe('SearchResultsResponseParser', () => {
	it('should return results without children as they are', () => {
		const packet = received([searchFileTag(70000, 'My Movie (2023).mkv', HASH_A, 12, 10), searchFileTag(70001, 'My Show 1x01.mkv', HASH_B, 3, 3)]);

		const { files } = SearchResultsResponseParser.fromPacket(packet);

		expect(files.map((file) => file.fileName)).toEqual(['My Movie (2023).mkv', 'My Show 1x01.mkv']);
		expect(files[0].hash).toEqual(HASH_A);
		expect(files[0].sizeFull).toBe(1500000000);
		expect(files[0].sourceCount).toBe(12);
		expect(files[0].completeSourceCount).toBe(10);
		expect(files[0].children).toBeUndefined();
		expect(files[1].children).toBeUndefined();
	});

	it('should attach the children to their parent instead of listing them as results', () => {
		const packet = received([
			searchFileTag(70000, 'My Movie (2023) (Dual).mkv', HASH_A, 12, 10),
			searchFileTag(70002, 'My Movie (2023) (Dual).mkv', HASH_A, 9, 8, 70000),
			searchFileTag(70003, 'My Movie (2023) (Spanish English) 1080p x265 AC3.mkv', HASH_A, 3, 2, 70000),
			searchFileTag(70001, 'My Show 1x01.mkv', HASH_B, 3, 3),
		]);

		const { files } = SearchResultsResponseParser.fromPacket(packet);

		expect(files.length).toBe(2);
		expect(files[0].fileName).toBe('My Movie (2023) (Dual).mkv');
		expect(files[0].sourceCount).toBe(12);
		expect(files[0].children).toEqual([
			{ fileName: 'My Movie (2023) (Dual).mkv', sourceCount: 9, completeSourceCount: 8 },
			{ fileName: 'My Movie (2023) (Spanish English) 1080p x265 AC3.mkv', sourceCount: 3, completeSourceCount: 2 },
		]);
		expect(files[1].children).toBeUndefined();
	});

	it('should find the parent wherever it is in the packet and drop a child without one', () => {
		const packet = received([
			searchFileTag(70002, 'My Movie (2023) 1080p.mkv', HASH_A, 3, 2, 70000),
			searchFileTag(70009, 'My Show 1x01 720p.mkv', HASH_B, 1, 1, 79999),
			searchFileTag(70000, 'My Movie (2023).mkv', HASH_A, 12, 10),
		]);

		const { files } = SearchResultsResponseParser.fromPacket(packet);

		expect(files.length).toBe(1);
		expect(files[0].children).toEqual([{ fileName: 'My Movie (2023) 1080p.mkv', sourceCount: 3, completeSourceCount: 2 }]);
	});
});
