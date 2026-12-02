import test from 'node:test';
import assert from 'node:assert/strict';
import {mentionedQuestion} from './mentions.js';
test('only explicit human mentions produce questions',()=>{
 const message={author:{bot:false},content:'<@123> reset error 410',mentions:[{id:'123'}]};
 assert.equal(mentionedQuestion(message,'123'),'reset error 410');
 assert.equal(mentionedQuestion({...message,author:{bot:true}},'123'),null);
 assert.equal(mentionedQuestion({...message,mentions:[]},'123'),null);
 assert.equal(mentionedQuestion({...message,webhook_id:'x'},'123'),null);
});
