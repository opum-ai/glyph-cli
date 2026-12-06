GCLI-174 check unit A (DEC-303 (a36) item 4): labels for all 52 sites are below. attrs 14/14, pydantic 20/20, luigi 18/18.

Tallies: attrs 14 true, 0 false. pydantic 14 true, 6 false. luigi 13 true, 5 false. No site is excluded.

How I worked: I read only my input directory /a (conventions sheet plus the three check-a.json files) and the three pinned checkouts. I ran no analyzer, glyph, LSP or test, and wrote no files. Targets are copied from each entry's targets[] as file:line:column qual.

## attrs (src/attr)
| drawIndex | file:line:column | verdict | category | reached target |
|---|---|---|---|---|
| 3 | src/attr/filters.py:63:25 | true | D | src/attr/filters.py:10:5 _split_what |
| 5 | src/attr/_make.py:195:21 | true | D | src/attr/_make.py:3404:5 pipe |
| 16 | src/attr/_make.py:2175:61 | true | K | src/attr/_make.py:3205:9 Converter._fmt_converter_call |
| 22 | src/attr/_version_info.py:68:16 | true | D | src/attr/_funcs.py:230:5 astuple |
| 30 | src/attr/validators.py:231:35 | true | D | src/attr/_make.py:3369:7 _AndValidator |
| 34 | src/attr/_make.py:2000:15 | true | D | src/attr/exceptions.py:47:7 NotAnAttrsClassError |
| 39 | src/attr/validators.py:654:19 | true | D | src/attr/converters.py:64:5 default_if_none |
| 45 | src/attr/_make.py:793:13 | true | D | src/attr/_make.py:1634:5 _generate_unique_filename |
| 46 | src/attr/_funcs.py:104:21 | true | D | src/attr/_funcs.py:152:5 _asdict_anything |
| 52 | src/attr/validators.py:330:12 | true | D | src/attr/validators.py:296:7 _IsCallableValidator |
| 55 | src/attr/_make.py:1202:16 | true | N (nearest; see note) | src/attr/_compat.py:116:9 _lazy_is_generator.is_gen |
| 57 | src/attr/validators.py:647:12 | true | D | src/attr/validators.py:613:7 _SubclassOfValidator |
| 61 | src/attr/_make.py:942:33 | true | D | src/attr/_make.py:509:5 _make_cached_property_getattr |
| 66 | src/attr/_make.py:1169:25 | true | D | src/attr/_make.py:1779:5 _make_order |

Notes on attrs:
- **#5:** this is the bare `pipe`, the module-level def in _make.py. `setters` is imported only as a module (setters.pipe is used elsewhere), so `setters.pipe` cannot be the target here.
- **#16:** column 61 falls inside the f-string's `{...}`, so the call executes. `converter` is a parameter annotated `Converter`.
- **#22:** _version_info.py has `from ._funcs import astuple`.
- **#55:** `is_gen` is unpacked from the local `sa_attrs`. That dict is filled only at _make.py:1182, with `_lazy_is_generator(on_setattr)`, so the call always reaches that function's nested closure `is_gen`. It cannot reach different targets, so I labelled it true rather than excluded. No category code fits a closure returned and passed through a tuple; N is the nearest.

## pydantic (pydantic)
| drawIndex | file:line:column | verdict | category | reached target |
|---|---|---|---|---|
| 4 | pydantic/experimental/pipeline.py:378:21 | true | S | pydantic/experimental/pipeline.py:380:9 _Pipeline._apply_pipeline |
| 7 | pydantic/experimental/pipeline.py:313:21 | true | S | pydantic/experimental/pipeline.py:130:9 _Pipeline.transform |
| 12 | pydantic/main.py:693:35 | true | D | pydantic/_internal/_typing_extra.py:134:5 parent_frame_namespace |
| 13 | pydantic/_internal/_generate_schema.py:393:47 | false | – | – |
| 17 | pydantic/types.py:2123:36 | false | – | – |
| 20 | pydantic/_internal/_generate_schema.py:973:26 | true | D | pydantic/_internal/_generate_schema.py:2581:5 apply_model_validators |
| 24 | pydantic/_internal/_generate_schema.py:405:60 | true | S | pydantic/_internal/_generate_schema.py:518:9 GenerateSchema._set_schema |
| 25 | pydantic/mypy.py:903:21 | true | S | pydantic/mypy.py:1137:9 PydanticModelTransformer.get_field_arguments |
| 50 | pydantic/_internal/_model_construction.py:252:17 | true | D | pydantic/_internal/_model_construction.py:546:5 complete_model_class |
| 55 | pydantic/_internal/_generate_schema.py:390:62 | false | – | – |
| 59 | pydantic/json_schema.py:2009:46 | true | S | pydantic/json_schema.py:2386:9 GenerateJsonSchema.get_title_from_name |
| 75 | pydantic/json_schema.py:2089:49 | true | S | pydantic/json_schema.py:2386:9 GenerateJsonSchema.get_title_from_name |
| 76 | pydantic/type_adapter.py:360:21 | true | S | pydantic/type_adapter.py:227:9 TypeAdapter._init_core_attrs |
| 81 | pydantic/_internal/_generate_schema.py:452:51 | true | S | pydantic/_internal/_generate_schema.py:1066:9 GenerateSchema._get_first_two_args_or_any |
| 82 | pydantic/json_schema.py:1119:21 | true | S | pydantic/json_schema.py:1132:9 GenerateJsonSchema._common_set_schema |
| 83 | pydantic/_internal/_generate_schema.py:1375:26 | true | D | pydantic/_internal/_type_refs.py:115:5 type_alias_type_ref |
| 89 | pydantic/_internal/_generate_schema.py:427:46 | true | S | pydantic/_internal/_generate_schema.py:626:9 GenerateSchema._path_schema |
| 95 | pydantic/functional_serializers.py:243:11 | false | – | – |
| 96 | pydantic/types.py:2008:33 | false | – | – |
| 97 | pydantic/_internal/_namespace_utils.py:38:9 | false | – | – |

Notes on pydantic:
- **#13, #17, #55, #96 (false):** each is `core_schema.X_schema()`. In both files `core_schema` is the pydantic_core module (_generate_schema.py:49 and types.py:33), not a GenerateJsonSchema instance, so the receiver does not match.
- **#95 and #97 (false):** each is a `class`/`def` line inside a docstring code fence.
- **#7:** `self` is annotated `_Pipeline[...]`, so this is `_Pipeline.transform`, not the mypy method of the same name.
- **#24, #81, #89:** these calls sit inside the handler lambdas in GenerateSchema's ClassVar dicts. The lambda's `self` parameter is the GenerateSchema instance (typed `Callable[[GenerateSchema, Any], ...]`, per the comment at line 377). Nothing in the package subclasses GenerateSchema, and each method has one definition.

## luigi (luigi)
| drawIndex | file:line:column | verdict | category | reached target |
|---|---|---|---|---|
| 2 | luigi/configuration/toml_parser.py:76:9 | false | – | – |
| 8 | luigi/contrib/hadoop.py:620:16 | false | – | – |
| 19 | luigi/contrib/ftp.py:243:18 | true | S | luigi/contrib/ftp.py:262:9 RemoteFileSystem._ftp_put |
| 20 | luigi/contrib/presto.py:262:16 | true | D | luigi/contrib/presto.py:118:7 PrestoTarget |
| 25 | luigi/contrib/ecs.py:93:20 | true | D | luigi/contrib/ecs.py:71:5 _get_task_statuses |
| 34 | luigi/format.py:232:9 | false | – | – |
| 39 | luigi/contrib/redshift.py:344:14 | true | S | luigi/contrib/redshift.py:422:9 S3CopyToTable.init_copy |
| 44 | luigi/contrib/s3.py:579:9 | false | – | – |
| 47 | luigi/tools/range.py:599:13 | true | D | luigi/tools/range.py:486:5 _constrain_glob |
| 48 | luigi/contrib/hadoop.py:325:19 | true | D | luigi/contrib/hadoop.py:227:7 HadoopJobError |
| 52 | luigi/tools/luigi_grep.py:45:21 | true | S | luigi/tools/luigi_grep.py:18:9 LuigiGrep._fetch_json |
| 54 | luigi/scheduler.py:957:14 | true | S | luigi/scheduler.py:759:9 Scheduler._update_priority |
| 57 | luigi/contrib/hdfs/format.py:90:19 | true | D | luigi/contrib/hdfs/format.py:13:7 HdfsAtomicWriteError |
| 64 | luigi/contrib/hdfs/webhdfs_client.py:54:29 | true | D | luigi/contrib/hdfs/webhdfs_client.py:38:7 webhdfs |
| 67 | luigi/contrib/hdfs/config.py:65:12 | true | D | luigi/contrib/hdfs/config.py:43:7 hadoopcli |
| 73 | luigi/contrib/hadoop.py:627:18 | true | S | luigi/contrib/hadoop.py:605:9 LocalJobRunner.sample |
| 77 | luigi/contrib/prometheus_metric.py:39:9 | false | – | – |
| 85 | luigi/contrib/ssh.py:90:39 | true | S | luigi/contrib/ssh.py:83:9 RemoteContext._host_ref |

Notes on luigi:
- **#2, #34, #44, #77 (false):** each is a bare `def` line; I confirmed each in the checkout.
- **#8 (false):** `output` is the local `StringIO()` from hadoop.py:612, a builtin, not `ReadableAzureBlobFile`.
- **#39:** the call is inside `S3CopyToTable.run`. There are only two `def init_copy` in the package (rdbms.py:242 `CopyToTable` and redshift.py:422), so by MRO the S3CopyToTable override wins. The redshift subclasses do not redefine it; the rdbms.py:71 mention is inside a docstring. I labelled it true, not excluded.
