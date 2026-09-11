const https = require('https');
const fs = require('fs');
const url = 'https://aws-amplify-prod-eu-north-1-artifacts.s3.eu-north-1.amazonaws.com/d3shghjn35n2dr/main/0000000022/BUILD/log.txt?X-Amz-Security-Token=IQoJb3JpZ2luX2VjEJ7%2F%2F%2F%2F%2F%2F%2F%2F%2F%2FwEaCmV1LW5vcnRoLTEiRzBFAiEA3xpRzJiC3%2BgssUxJM%2BEJFFUk2uJgQLtBj8zVQYMeys0CIBC4Ed1XNyuUcJvP3V79gSODT7SeKq2KMQM5jnHctVjcKtYECGgQAxoMMzE1Mjc2Mjg4NzgwIgwF%2BeZBE8fXWZUJHLUqswTiWFs%2FdDzWXKhOl62dYr8vZc6QoXGVNX7ps0i%2BVdKOS5jpMRS%2FzDMeAejYOoBf00rK1J%2Fl%2BzlxTRuFN3KadiaSJgPXck8CWePNHaB%2BVHG3dBwWw9zXieBAoibVb6tN2cDbbYp1%2FtkU2NgYIj9SkwiEUxmFgFrs7%2Fezy9r%2B1qBqZQNxkzzn93lKBF0i%2FOwkrWjiKVuoOxWPOXITIdtkmJXP%2BsAIQYDSeelHbWx6kxxcsmzidsdHkW3g2U0JjUeh2yKEFFV9VMy%2F%2FDlO5y1mNxrTdViR2M0kykBAXYURzI3kV2zHjD2kpDl8QKP%2FntO%2FBlcua6IKgROj%2B7%2F6HOOctlsbQbvBC%2BHyjOicowhIwgMHD2qJ973cqo%2Bp6BkPyQ4AN0eluzYtodDHjF%2BeF18%2BYKSO6VM%2BkIMeMZkgRx774Uqv6sx%2FnvQynlN5Q0oHKHAKOSteL8fcmMjiC3SyDNTvYI4wpLN%2FGmMeaQngzv0buzrEH7LH3hYF3sdJh0RwMWfXJnB0fxtL%2BFtQvq33TETElVK32AX98LbJVU7J5K%2BSDF6nZHKSGX7WbRas8LQKXJE2UIkjOHhdF%2BT3HtDwxsTwdU4PHMrM7Kq9df5NulJ0pGbZZ2oAqjeCZ3CxfnStC%2FJdbsy4P2RTWOgpQy1prniuWlLS1kUkav2JkBXtLJxvOdUM7MT94i1x2u0OvXGmaQn0YGfiK6XulTNkKoppYnhVf%2BGBO4JQWJ1Dew0zYr2xBCTZqIni5DCg%2FIPVBjqjAZUCZFnvee%2BfUTaBCshxQ8DXaOLAm1FHv2paCutYTYy1jayAqG9DF7XYNlu3HeznPaMUk1Y3UoYh3iD4uiJuDqLaf0Rvgw6irWc6pfd9XSW0LvFuk9bn8fPCmAxbvc6kDuronSzXjpZWzt1fHESaVXu7yibqPOg%2BdhCTsYL1jEEJiej3UV7SUM%2BmFLjqZbh2VC6bbjXWyiuAx%2Bi%2Bxdm6PRlWB8M%3D&X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Date=20260909T084518Z&X-Amz-SignedHeaders=host&X-Amz-Expires=3600&X-Amz-Credential=ASIAUSZ7OMMGDCBTXH7K%2F20260909%2Feu-north-1%2Fs3%2Faws4_request&X-Amz-Signature=d21a947d3199fe9f9e192f706ba2c0b038a270f21ceb291d49fb4b6d1312d13d';

https.get(url, (res) => {
  let data = '';
  res.on('data', (chunk) => { data += chunk; });
  res.on('end', () => {
    fs.writeFileSync('build22.txt', data);
    console.log(data.split('\\n').slice(-50).join('\\n'));
  });
}).on('error', (err) => {
  console.log('Error: ' + err.message);
});
