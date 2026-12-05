let input = ''
process.stdin.setEncoding('utf8')
for await (const chunk of process.stdin) input += chunk
console.log(JSON.stringify({ type: 'result', subtype: 'success', result: '', structured_output: { characters: input.length } }))
