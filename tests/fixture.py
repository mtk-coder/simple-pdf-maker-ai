import io
import zipfile
P='http://schemas.openxmlformats.org/presentationml/2006/main'
A='http://schemas.openxmlformats.org/drawingml/2006/main'
R='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
REL='http://schemas.openxmlformats.org/package/2006/relationships'
def make():
    stream=io.BytesIO()
    with zipfile.ZipFile(stream,'w',zipfile.ZIP_DEFLATED) as z:
        z.writestr("ppt/presentation.xml", f'<p:presentation xmlns:p="{P}" xmlns:r="{R}"><p:sldIdLst><p:sldId id="257" r:id="rId2"/><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>')
        z.writestr("ppt/_rels/presentation.xml.rels", f'<Relationships xmlns="{REL}"><Relationship Id="rId1" Target="slides/slide1.xml"/><Relationship Id="rId2" Target="/ppt/slides/slide2.xml"/></Relationships>')
        for i in (1,2):
            z.writestr(f"ppt/slides/slide{i}.xml", f'''<p:sld xmlns:p="{P}" xmlns:a="{A}">
             <p:cSld><p:spTree><p:sp><p:spPr><a:xfrm><a:off x="914400" y="914400"/><a:ext cx="7200000" cy="1600000"/></a:xfrm></p:spPr>
             <p:txBody><a:p><a:r><a:rPr sz="2400" b="1"/><a:t>Editable slide {i}</a:t></a:r></a:p><a:p><a:r><a:t>Next line</a:t></a:r></a:p></p:txBody>
             </p:sp></p:spTree></p:cSld></p:sld>''')
    return stream.getvalue()
if __name__=="__main__":
    import sys
    from pathlib import Path
    Path(sys.argv[1]).write_bytes(make())
