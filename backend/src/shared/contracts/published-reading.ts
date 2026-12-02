import type {DbTx} from '../../core/database/database.service';
export type PublishedReadingSnapshot={id:string;workId:string;number:number;title:string;publishedAt:string;medium:'novel'|'comic';revision:number;revisionId:string;body:string|null;assetIds:string[];previous:ChapterLink|null;next:ChapterLink|null};
export type ChapterLink={id:string;workId:string;number:number;title:string;publishedAt:string};
export interface PublishedReadingAccess {read(tx:DbTx,workId:string,selector:{id:string}|{number:number},mode?:'safe'|'all'):Promise<PublishedReadingSnapshot|null>;lockPublished(tx:DbTx,workId:string,chapterId:string):Promise<{id:string;revisionId:string;ownerId:string}|null>;}
export const PUBLISHED_READING_ACCESS=Symbol('PublishedReadingAccess');
