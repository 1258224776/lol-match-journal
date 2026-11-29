#!/usr/bin/env python3
"""Expose only the fixed PostgreSQL container on host loopback for SSH replication."""
import asyncio, ipaddress, json
active = 0
async def endpoint():
    process=await asyncio.create_subprocess_exec('docker','inspect','lol-postgres-1',stdout=asyncio.subprocess.PIPE,stderr=asyncio.subprocess.DEVNULL)
    output,_=await asyncio.wait_for(process.communicate(),timeout=5)
    if process.returncode: raise ConnectionError('PostgreSQL container unavailable')
    info=json.loads(output)[0]
    address=info['NetworkSettings']['Networks']['lol_data']['IPAddress']
    if not ipaddress.ip_address(address).is_private: raise ConnectionError('Unexpected database network')
    return address
async def copy(reader,writer):
    while block:=await reader.read(65536):
        writer.write(block)
        await writer.drain()
async def connection(reader,writer):
    global active
    upstream=None
    tasks=[]
    if active>=16:
        writer.close(); return
    active+=1
    try:
        host=await endpoint()
        source,upstream=await asyncio.wait_for(asyncio.open_connection(host,5432),timeout=5)
        tasks=[asyncio.create_task(copy(reader,upstream)),asyncio.create_task(copy(source,writer))]
        await asyncio.wait(tasks,return_when=asyncio.FIRST_COMPLETED)
    except (Exception,asyncio.CancelledError):
        pass
    finally:
        for task in tasks: task.cancel()
        if tasks: await asyncio.gather(*tasks,return_exceptions=True)
        for stream in (writer,upstream):
            if stream:
                stream.close()
                try: await stream.wait_closed()
                except Exception: pass
        active-=1
async def main():
    server=await asyncio.start_server(connection,'127.0.0.1',15432)
    async with server: await server.serve_forever()
if __name__=='__main__': asyncio.run(main())
