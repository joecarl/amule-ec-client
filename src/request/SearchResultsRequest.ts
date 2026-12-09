/**
 * Search Results Request - Get search results
 */

import { Request } from './Request';
import { ECOpCode, ECTagName } from '../ec/Codes';
import { CustomTag } from '../ec/tag/Tag';

export class SearchResultsRequest extends Request {
	constructor() {
		super(ECOpCode.EC_OP_SEARCH_RESULTS);

		// aMule 3.1.0+ adds the children of each result when this empty tag is present; older daemons ignore it
		this.addTag(new CustomTag(ECTagName.EC_TAG_SEARCH_PARENT, Buffer.alloc(0)));
	}
}
